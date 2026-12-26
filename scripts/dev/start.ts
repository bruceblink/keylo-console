import { spawn, type ChildProcess } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { lstatSync, readdirSync, readFileSync, realpathSync } from 'node:fs'
import { rm } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join, resolve, sep } from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'
import { parseEnv } from 'node:util'

import { Effect } from 'effect'

import { errorMessage, runScript, tryAsync, trySync } from '../effect-script.ts'
import { waitForDevApi } from './api-endpoint.ts'
import { ensureConsole } from './dev-console-binary.ts'
import { resolveDevScript, stopDevProcess } from './dev-services.ts'
import { sessionCommand, startSession } from './dev-session.ts'
import { acquireHatchetDirectory } from './hatchet-data.ts'
import { discoverApps, type DevApp } from './workspace.ts'

type Launch = (app: DevApp, env?: NodeJS.ProcessEnv) => ChildProcess

const workspace = resolve(import.meta.dirname, '../..')

export async function resetLiteDataDir(source: NodeJS.ProcessEnv) {
  if (source.NODE_ENV === 'production' || source.APP_ROLE === 'worker') {
    throw new Error('禁止在 NODE_ENV=production 或 APP_ROLE=worker 下重置 dev:lite 数据')
  }
  // API 由 vp 在 apps/api 下启动，重置与启动要使用同一个相对路径基准。
  const configured = source.LIKANUG_CONSOLE_DEV_LITE_DIR?.trim()
  const dir = configured
    ? resolve(workspace, 'apps/api', configured)
    : join(workspace, '.cache/dev-lite')
  for (let path = dir; path !== dirname(path); path = dirname(path)) {
    if (lstatSync(path, { throwIfNoEntry: false })?.isSymbolicLink()) {
      throw new Error(`拒绝重置经过符号链接的 dev:lite 目录：${path}`)
    }
  }
  if (!lstatSync(dir, { throwIfNoEntry: false })) {
    return dir
  }
  const root = realpathSync(dir)
  if (
    root === dirname(root) ||
    [workspace, homedir()].some((path) => {
      const protectedPath = realpathSync(path)
      return protectedPath === root || protectedPath.startsWith(root + sep)
    })
  ) {
    throw new Error(`拒绝重置受保护的目录：${root}`)
  }
  if (readdirSync(root).length === 0) {
    return root
  }
  const marker = join(root, '.likanug-console-dev-lite')
  if (!lstatSync(marker, { throwIfNoEntry: false })?.isFile()) {
    throw new Error(
      `拒绝重置非空目录：${root}。请确认仅用于 dev:lite 后手动创建 .likanug-console-dev-lite 标记文件`,
    )
  }
  // 先检查所有子目录，再清理，保留标记与无关文件。
  const targets = ['pglite', 'storage', 'hatchet'].map((name) => join(root, name))
  for (const target of targets) {
    const stat = lstatSync(target, { throwIfNoEntry: false })
    if (stat && !stat.isDirectory()) {
      throw new Error(`拒绝重置符号链接或非目录：${target}`)
    }
  }
  const release = acquireHatchetDirectory(join(root, 'hatchet'), true)
  try {
    await Promise.all(targets.map((path) => rm(path, { recursive: true, force: true })))
  } finally {
    release()
  }
  return root
}

/** `dev:lite [api|all] [--reset] [-- 其他参数]`：子目标与重置标记不进 vp 的转发参数。 */
function parseLiteArgs(rawArgs: string[]) {
  const args = []
  let reset = process.env.LIKANUG_CONSOLE_DEV_LITE_RESET === '1'
  let target: 'all' | 'api' = 'all'
  for (const arg of rawArgs) {
    if (arg === '--reset') {
      reset = true
    } else if ((arg === 'api' || arg === 'all') && args.length === 0 && target === 'all') {
      target = arg
    } else {
      args.push(arg)
    }
  }
  return { args, reset, target }
}

/** 解析启动目标和转发参数。后台无目标时只启动产品管理台。 */
export function resolveDevTarget(rawTarget: string, rawArgs: string[]) {
  if (rawTarget === 'up') {
    if (rawArgs.length > 1 || (rawArgs.length && !['all', 'lite'].includes(rawArgs[0]!))) {
      return undefined
    }
    return { background: true, target: rawArgs[0] ?? 'admin', args: [] }
  }
  const defaultTarget = !rawTarget || rawTarget.startsWith('-')
  return {
    background: false,
    target: defaultTarget ? 'admin' : rawTarget,
    args: defaultTarget && rawTarget ? [rawTarget, ...rawArgs] : rawArgs,
  }
}

function printHelp() {
  console.log(`用法：pnpm dev [all | lite | 应用目录名] [-- 应用参数]
  不传目标时启动直连 Keylo 的管理台。all 和 lite 启动原开发环境。
  install                  安装或检查本机开发终端
  up [all|lite]            后台启动产品管理台，或显式启动原联合环境
  attach / down            连接 / 关闭本工作区会话
  status [--json]          查看服务状态
  start|stop|restart 名称  管理指定服务（或 all）
  inspect 请求ID           查看本次会话允许展示的请求和响应
  trace 追踪ID             查看本次会话摘要与调用链
  errors [--since 5m]      查询历史异常，更多选项见 pnpm logs --help
  ? 帮助  ←→ 服务  r 重启  i 输入  d 留在后台  q 关闭全部
  LIKANUG_CONSOLE_DEV_PLAIN=1 使用普通日志`)
}

function launchDevApp(
  vp: string,
  app: DevApp,
  env: NodeJS.ProcessEnv,
  args: string[],
  together: boolean,
) {
  // 用 Node 执行本地入口，避免在 Windows 上经过 .cmd 转发终端输入。
  return spawn(
    process.execPath,
    [
      vp,
      'run',
      '--no-cache',
      '--fail-if-no-match',
      '--log=labeled',
      `--filter=${app.packageName}`,
      resolveDevScript(app, together),
      ...args,
    ],
    {
      cwd: workspace,
      detached: together && process.platform !== 'win32',
      stdio: 'inherit',
      env,
    },
  )
}

const start = Effect.gen(function* () {
  const [rawTarget = '', ...rawArgs] = process.argv.slice(2)
  if (['--help', '-h', 'help'].includes(rawTarget) || rawArgs[0] === '--help') {
    printHelp()
    return
  }
  if (rawTarget === 'install') {
    console.log('开发终端可用', yield* tryAsync(() => ensureConsole()))
    return
  }
  if (rawTarget === 'errors') {
    return yield* tryAsync(() =>
      startSingle(
        spawn(process.execPath, [join(import.meta.dirname, 'logs.ts'), '--issues', ...rawArgs], {
          stdio: 'inherit',
        }),
      ),
    )
  }
  if (
    ['attach', 'down', 'status', 'start', 'stop', 'restart', 'inspect', 'trace'].includes(rawTarget)
  ) {
    return yield* tryAsync(() => sessionCommand(rawTarget, rawArgs))
  }
  const selection = resolveDevTarget(rawTarget, rawArgs)
  if (!selection) {
    return yield* Effect.fail(new Error('用法：pnpm dev up [all|lite]'))
  }
  const { background, target: selected } = selection
  const interactive =
    process.stdin.isTTY && process.stdout.isTTY && (!process.env.CI || process.env.CI === 'false')
  let targetName = selected
  let args = selection.args
  let liteMode = false

  if (selected === 'lite') {
    liteMode = true
    const lite = parseLiteArgs(args)
    targetName = lite.target
    args = lite.args
    if (lite.reset) {
      const liteDir = yield* tryAsync(() => {
        // 与 dev.ts 子进程的 --env-file-if-exists 一致，显式环境变量优先。
        const file = join(workspace, '.env')
        const defaults = lstatSync(file, { throwIfNoEntry: false })
          ? parseEnv(readFileSync(file, 'utf8'))
          : {}
        return resetLiteDataDir({ ...defaults, ...process.env })
      })
      process.stdout.write(`[dev:lite] 已重置本地数据目录：${liteDir}\n`)
    }
  }

  const vp = yield* trySync(() => fileURLToPath(import.meta.resolve('vite-plus/bin')))
  const together = targetName === 'all'
  const apps = yield* trySync(() => discoverApps(vp))
  const target = apps.find((app) => app.name === (together ? 'api' : targetName))
  if (!target) {
    return yield* Effect.fail(
      new Error(
        `找不到开发应用 ${together ? 'api' : targetName}，可用目标：all、lite、${apps.map((app) => app.name).join('、')}`,
      ),
    )
  }
  const dashboard =
    !liteMode &&
    together &&
    interactive &&
    process.env.TERM !== 'dumb' &&
    process.env.LIKANUG_CONSOLE_DEV_PLAIN !== '1'
  if (dashboard && !background) {
    yield* tryAsync(() =>
      ensureConsole().catch((error: unknown) => {
        console.warn('开发终端不可用，使用普通日志。', errorMessage(error))
      }),
    )
  }
  const baseEnv = liteMode ? { ...process.env, LIKANUG_CONSOLE_DEV_LITE: '1' } : process.env
  const taskArgs = args[0] === '--' ? args.slice(1) : args
  if (dashboard || background) {
    return yield* tryAsync(() =>
      startSession(
        together ? [target, ...apps.filter((app) => app !== target)] : [target],
        taskArgs,
        baseEnv,
        background,
      ),
    )
  }
  // 应用之间由启动器并行调度，每个应用内部的前置任务按工作区依赖顺序执行。
  const run: Launch = (app, env = baseEnv) => launchDevApp(vp, app, env, taskArgs, together)

  if (targetName === 'all') {
    return yield* tryAsync(() =>
      startTogether(
        run,
        baseEnv,
        target,
        apps.filter((app) => app !== target),
      ),
    )
  }

  return yield* tryAsync(() => startSingle(run(target, baseEnv)))
})

async function startSingle(child: ChildProcess) {
  // 终端的中断也会送到子进程。等它清理任务后再退出启动脚本；收到 SIGTERM 时转发给子进程确保级联优雅停机。
  const onInterrupt = () => {}
  const onTerminate = () => {
    if (child.exitCode === null && child.signalCode === null) {
      child.kill('SIGTERM')
    }
  }
  process.on('SIGINT', onInterrupt)
  process.on('SIGTERM', onTerminate)
  try {
    return await exitCode(child)
  } finally {
    process.off('SIGINT', onInterrupt)
    process.off('SIGTERM', onTerminate)
  }
}

async function exitCode(child: ChildProcess) {
  const [code, signal] = await once(child, 'exit')
  return code ?? (signal === 'SIGINT' ? 130 : 1)
}

async function startTogether(
  run: Launch,
  baseEnv: NodeJS.ProcessEnv,
  api: DevApp,
  clients: DevApp[],
) {
  const session = randomUUID().replaceAll('-', '')
  const stopped = new AbortController()
  // Embedded 冷启动包含两个并行下载和首次 PostgreSQL 初始化。
  const timeout = AbortSignal.timeout(600_000)
  const children: ChildProcess[] = []
  const exits: Promise<number>[] = []
  const launch = (app: DevApp, env: NodeJS.ProcessEnv) => {
    const child = run(app, env)
    children.push(child)
    const exited = exitCode(child)
    exits.push(exited)
    void exited.then(
      () => stopped.abort(),
      () => stopped.abort(),
    )
    return exited
  }
  let stopping = false
  const stop = (signal: NodeJS.Signals) => {
    if (stopping) {
      return
    }
    stopping = true
    stopped.abort()
    for (const child of children) {
      if (child.exitCode === null && child.signalCode === null) {
        stopDevProcess(child, signal, () => console.error('关闭开发服务进程组失败'))
      }
    }
  }
  process.on('SIGHUP', stop)
  process.on('SIGINT', stop)
  process.on('SIGTERM', stop)
  try {
    const sessionEnv = { ...baseEnv, LIKANUG_CONSOLE_DEV_SESSION: session }
    void launch(api, sessionEnv)
    for (const app of clients) {
      void launch(app, sessionEnv)
    }
    try {
      await waitForDevApi(session, AbortSignal.any([stopped.signal, timeout]))
    } catch (error) {
      if (stopped.signal.aborted) {
        return (await Promise.race(exits)) || 1
      }
      if (timeout.aborted) {
        throw new Error('等待 API 的 /readyz 就绪超时', { cause: error })
      }
      throw error
    }
    const result = await Promise.race(exits)
    return result
  } finally {
    stop('SIGTERM')
    await Promise.allSettled(exits)
    process.off('SIGHUP', stop)
    process.off('SIGINT', stop)
    process.off('SIGTERM', stop)
  }
}

if (import.meta.main) {
  await runScript(start, (error) => {
    console.error('启动开发环境失败', errorMessage(error))
  })
}
