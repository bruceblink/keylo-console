import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { readFile, writeFile } from 'node:fs/promises'
import process from 'node:process'

/** 使用 git diff --no-renames --name-status -z，重命名两端均参与归属判断。 */
export async function readMatrixChanges(path) {
  if (!path) {
    return undefined
  }
  try {
    const fields = new TextDecoder('utf-8', { fatal: true })
      .decode(await readFile(path))
      .split('\0')
    if (fields.pop() !== '' || fields.length === 0 || fields.length % 2 !== 0) {
      return undefined
    }
    const changes = []
    for (let index = 0; index < fields.length; index += 2) {
      const status = fields[index]
      const file = fields[index + 1]
      if (!['A', 'M', 'D'].includes(status) || !file) {
        return undefined
      }
      changes.push({ status, path: file })
    }
    return changes
  } catch (error) {
    console.warn('无法读取变更清单，将执行完整验证。', error.message)
    return undefined
  }
}

// 仅浏览器 / E2E 测试源码独立新增或修改：根 Vitest 不收集这些文件。
// 删除、测试基础设施、配置、产品源码、未知路径或缺失 diff 一律走原全量门禁。
export function browserTestOnly(changes) {
  if (!changes?.length) {
    return false
  }
  const browserTest =
    /^apps\/admin\/(?:src\/.+\.browser\.test\.tsx?|e2e\/(?!.*\.setup\.spec\.ts$)[^/]+\.spec\.ts)$/
  const docs = /^docs\/.+\.mdx?$/
  return (
    changes.some(({ path }) => browserTest.test(path)) &&
    changes.every(
      ({ path, status }) =>
        (status === 'A' || status === 'M') && (browserTest.test(path) || docs.test(path)),
    )
  )
}

// 只把开关交给工作流，文件名始终经参数数组传递。
export function ciChecks(changes, matrix) {
  const paths = changes?.map(({ path }) => path) ?? []
  const has = (pattern) => paths.some((path) => pattern.test(path))
  const scopes = matrix?.testScopes
  // 派生工程默认完整验证；只对明确不在根单测收集范围的测试源码触发快路径。
  if (!matrix && browserTestOnly(changes)) {
    return {
      full: false,
      units: false,
      tools: false,
      buildNative: false,
      native: false,
      pdf: false,
      matrixNative: false,
    }
  }
  const units = !scopes || scopes.core || scopes.modules.length > 0 || !!scopes.extra?.length
  const full = matrix?.mode === 'full'
  const matrixNative =
    full || !!matrix?.scenarios.some(({ selected }) => selected.includes('exports'))
  return {
    full,
    units,
    tools:
      !changes ||
      has(
        /^(?:scripts\/(?:mcp|dev|codegen|template)\/|libs\/registry-plugin\/|(?:pnpm-|package\.json)|\.github\/workflows\/ci\.yml)/,
      ),
    // 核心与跨域回归可能通过真实文件接口间接使用引擎。
    buildNative: !scopes || scopes.core || matrixNative || !!scopes.extra?.length,
    native: !scopes || has(/^libs\/(?:excelize|csv)\//),
    pdf: !scopes || scopes.modules.includes('printing') || has(/^libs\/contract\/src\/core\//),
    matrixNative,
  }
}

export async function uiChecks(changes) {
  if (
    !changes ||
    changes.some(({ path }) =>
      /^(?:\.github\/workflows\/ci\.yml|scripts\/dev\/ci(?:\.test)?\.mjs)$/.test(path),
    )
  ) {
    return ['test:browser', 'test:e2e'].map((command) => [
      '--filter',
      '@likanug-console/admin',
      command,
    ])
  }
  const { readDomainIndex } = await import('@likanug-console/registry-plugin')
  const { plan } = await import('./verify.ts')
  const { steps } = plan(changes, await readDomainIndex(process.cwd()), { local: false })
  return steps.filter(
    ([flag, pkg, task]) =>
      flag === '--filter' &&
      pkg === '@likanug-console/admin' &&
      (task === 'test:browser' || task === 'test:e2e'),
  )
}

if (import.meta.main) {
  const [file, mode] = process.argv.slice(2)
  if (mode === '--ui') {
    const steps = await uiChecks(await readMatrixChanges(file))
    if (steps.length) {
      const pnpm = (...args) => execFileSync('pnpm', args, { stdio: 'inherit' })
      pnpm(
        '--filter',
        '@likanug-console/admin',
        'exec',
        'playwright',
        'install',
        '--with-deps',
        ...(process.env.PLAYWRIGHT_CHANNEL === 'chromium' ? ['--no-shell'] : []),
        'chromium',
      )
      for (const step of steps) {
        // CI 的默认开发服务器使用每个浏览器上下文独立的模拟接口；
        // 真实 E2E_BASE_URL 始终保留项目原来的单 worker 约束。
        const mockE2E = step[2] === 'test:e2e' && process.env.CI && !process.env.E2E_BASE_URL
        pnpm(...step, ...(mockE2E ? ['--workers=2'] : []))
      }
    }
  } else {
    const { BASE_SHA: base, HEAD_SHA: head } = process.env
    let diff = Buffer.alloc(0)
    if ([base, head].every((sha) => /^[0-9a-f]{40}$/.test(sha))) {
      try {
        diff = execFileSync('git', [
          'diff',
          '--no-renames',
          '--name-status',
          '-z',
          base + '...' + head,
          '--',
        ])
      } catch {
        console.warn('无法读取 PR 差异，运行完整验证')
      }
    }
    await writeFile(file, diff)
    const changes = await readMatrixChanges(file)
    // 派生工程不带模板工具，沿用完整根单测。
    const matrix = existsSync('scripts/template/modules.mjs')
      ? (await import('../template/modules.mjs')).planTemplateMatrix(changes)
      : undefined
    for (const [key, value] of Object.entries(ciChecks(changes, matrix))) {
      console.log(key + '=' + value)
    }
  }
}
