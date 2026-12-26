import { execFileSync } from 'node:child_process'
import {
  globSync,
  lstatSync,
  readdirSync,
  readFileSync,
  realpathSync,
  writeFileSync,
} from 'node:fs'
import { extname, join, relative, resolve } from 'node:path'
import process from 'node:process'

import { Effect } from 'effect'

import { runScript, trySync } from '../effect-script.ts'

const args = process.argv.slice(2)
const dryRun = args.includes('--dry-run')
let sourceName = 'verluma'
let targetName: string | undefined
let invalidArgs = false
for (let i = 0; i < args.length; i++) {
  const arg = args[i] ?? ''
  if (arg === '--dry-run') {
    continue
  }
  if (arg === '--from') {
    sourceName = args[++i] ?? ''
  } else if (arg.startsWith('-') || targetName !== undefined) {
    invalidArgs = true
  } else {
    targetName = arg
  }
}
const projectPattern = /^[a-z][a-z0-9-]{1,30}$/
if (
  invalidArgs ||
  !targetName ||
  !projectPattern.test(targetName) ||
  !projectPattern.test(sourceName) ||
  sourceName === targetName
) {
  console.error('用法：pnpm rename <project-name> [--from <old-project-name>] [--dry-run]')
  console.error('示例：pnpm rename acme-cloud --from old-console --dry-run')
  console.error('要求：小写字母开头，仅含 a-z / 0-9 / -，长度 2~31 位，源名与目标名必须不同。')
  process.exit(1)
}

function spellings(name: string) {
  const snake = name.replaceAll('-', '_')
  const words = name.split('-').map((part) => part.charAt(0).toUpperCase() + part.slice(1))
  const pascal = words.join('')
  return {
    snake,
    upper: snake.toUpperCase(),
    pascal,
    camel: pascal.charAt(0).toLowerCase() + pascal.slice(1),
    title: words.join(' '),
  }
}
const targetSlug = targetName
const source = spellings(sourceName)
const target = spellings(targetName)

const SKIP_DIRS = new Set([
  'node_modules',
  '.git',
  '.agents',
  '.tanstack',
  '.cache',
  'dist',
  'target',
  '.logs',
  'coverage',
  'test-results',
  'playwright-report',
])
const TEXT_EXTS = new Set([
  '.ts',
  '.tsx',
  '.js',
  '.mjs',
  '.json',
  '.md',
  '.yml',
  '.yaml',
  '.sql',
  '.html',
  '.css',
  '.cedar',
  '.example',
  '.txt',
])

// 固定的工具名、磁盘路径和上游定位参数随模板交付，业务包名和规则命名空间随项目改名。
const fixedToolNames = [
  /https:\/\/github\.com\/zhe-qi\/verluma(?:\.git)?(?=[/\s)"'<>]|$)/,
  /oxlint-verluma-plugin(?:\.test)?\.mjs/,
  /verluma-banner\.jpg/,
  /\bverluma-(?:excelize|csv)\b/,
  /\bverluma_csv\.wasm\b/,
  /verluma\.(?:accept\.lock|lock|ts)\b/,
  /pnpm (?:run )?verluma\b/,
  /"verluma"(?=\s*:\s*"node scripts\/dev\/verluma\.ts")/,
  /VERLUMA_UPSTREAM(?:=\.\.\/verluma)?/,
]
const replacements = new Map([
  [`@${sourceName}/`, `@${targetName}/`],
  [`${source.snake}_`, `${target.snake}_`],
  [source.upper, target.upper],
  [source.pascal, target.pascal],
])
if (source.snake !== sourceName) {
  replacements.set(source.snake, target.snake)
}
if (source.camel !== sourceName) {
  replacements.set(source.camel, target.camel)
}
if (source.title !== source.pascal) {
  replacements.set(source.title, target.title)
}

function escapeRegex(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}
const renameTokens = new RegExp(
  [
    ...fixedToolNames.map((name) => name.source),
    ...Array.from(replacements.keys(), escapeRegex),
    escapeRegex(sourceName),
  ].join('|'),
  'g',
)

function collectFiles(dir: string, acc: string[] = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const { name } = entry
    if (SKIP_DIRS.has(name)) {
      continue
    }
    const full = join(dir, name)
    if (entry.isDirectory()) {
      collectFiles(full, acc)
    } else if (
      entry.isFile() &&
      (name === 'Dockerfile' || name === '.env.example' || TEXT_EXTS.has(extname(name)))
    ) {
      if (name !== 'pnpm-lock.yaml' && name !== 'rename.ts' && name !== 'template-origin.md') {
        acc.push(full)
      }
    }
  }
  return acc
}

await runScript(
  Effect.gen(function* () {
    const root = resolve(process.cwd())
    const files = yield* trySync(() => {
      // 只纳入仓库技能入口，保留其他本地代理配置和链接目标。
      const guides = globSync('.agents/skills/*/SKILL.md', { cwd: root })
        .map((file) => join(root, file))
        .filter((file) => lstatSync(file).isFile() && realpathSync(file) === file)
      return collectFiles(root, guides)
    })
    const changed: string[] = []

    for (const file of files) {
      const original = yield* trySync(() => readFileSync(file, 'utf8'))
      const projectName = extname(file) === '.sql' ? target.snake : targetSlug
      const updated = original.replace(renameTokens, (token, offset: number) => {
        if (token !== sourceName) {
          return replacements.get(token) ?? token
        }
        // 包名允许连字符，TypeScript 标识符和同名的 Redis 命令须保留驼峰写法。
        return sourceName === source.camel && /[A-Z]/.test(original.charAt(offset + token.length))
          ? target.camel
          : projectName
      })

      if (updated !== original) {
        changed.push(relative(root, file))
        if (dryRun) {
          console.log(`[dry-run] ${file}`)
        } else {
          yield* trySync(() => writeFileSync(file, updated, 'utf8'))
        }
      }
    }

    if (!dryRun && changed.length && root === resolve(import.meta.dirname, '../..')) {
      // 只整理本次更名影响的文件，避免改动其他业务代码。
      const sources = changed.filter((file) => /\.(?:[jt]sx?|mjs|json|css)$/.test(file))
      if (sources.length) {
        yield* trySync(() =>
          execFileSync(
            'pnpm',
            ['exec', 'vp', 'fmt', '-c', '.oxfmtrc.json', '--write', '--', ...sources],
            {
              stdio: 'inherit',
            },
          ),
        )
      }
      // 包名长度变化会影响生成代码的折行。重装依赖前，新名称的 bin 还未链接。
      yield* trySync(() =>
        execFileSync(process.execPath, ['libs/registry-plugin/src/cli.ts'], { stdio: 'inherit' }),
      )
    }
    console.log(
      dryRun
        ? `✓ [dry-run] 共扫描 ${files.length} 个文件，将更新 ${changed.length} 个文件。`
        : `✓ 已将项目重命名为 ${targetName}（共更新 ${changed.length} 个文件），请随后执行 pnpm install 刷新 lockfile。`,
    )
  }),
)
