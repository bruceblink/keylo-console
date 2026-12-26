import { once } from 'node:events'
import { Agent } from 'node:http'
import { Socket } from 'node:net'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { callbackify } from 'node:util'

import { defineConfig, loadEnv, type ProxyOptions } from 'vite-plus'

import { resolveDevApi } from '../../scripts/dev/api-endpoint.ts'
import { createAdminConfig } from './vite.config.ts'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

function referenceApiProxy(mode: string) {
  const { APP_PORT = '3000' } = loadEnv(mode, path.resolve(__dirname, '../..'), 'APP_PORT')
  const configuredOrigin = `http://localhost:${APP_PORT}`
  const agent = new Agent({ keepAlive: true })
  // 在已连接的套接字上确认端口归属，再允许代理发送请求头和 Cookie。
  agent.createConnection = (options, callback) => {
    if (!callback) {
      throw new Error('代理连接缺少回调')
    }
    const socket = new Socket()
    let socketError: Error | undefined
    const captureError = (error: Error) => {
      socketError = error
    }
    socket.on('error', captureError)
    const connect = async () => {
      const expected = await resolveDevApi(configuredOrigin)
      const port = Number(options.port)
      const host = options.hostname ?? options.host ?? 'localhost'
      socket.connect(port, host)
      await once(socket, 'connect')
      const active = await resolveDevApi(configuredOrigin)
      const url = new URL(active.origin)
      if (
        expected.record !== active.record ||
        Number(url.port || 80) !== port ||
        url.hostname.replace(/^\[|\]$/g, '') !== host
      ) {
        throw new Error('开发 API 已切换端口')
      }
    }
    callbackify(connect)((failure: Error | null) => {
      socket.off('error', captureError)
      const error = failure ?? socketError ?? null
      if (error) {
        socket.destroy()
      }
      callback(error, socket)
    })
    return undefined
  }
  return {
    '/api': {
      agent,
      changeOrigin: true,
      configure(_proxy, options) {
        options.bypass = async (request, response) => {
          try {
            options.target = (await resolveDevApi(configuredOrigin)).origin
          } catch {
            response
              ?.writeHead(503, { 'content-type': 'text/plain; charset=utf-8' })
              .end('Keylo Console 尚未连接到本地开发服务')
            return request.url
          }
        }
      },
    },
  } satisfies Record<string, ProxyOptions>
}

// 仅供原开发服务和回归测试使用，禁止生成产品构建或启动产品预览。
export default defineConfig(({ command, mode, isPreview }) => {
  if (command !== 'serve' || isPreview) {
    throw new Error('参考配置只支持开发服务')
  }
  const config = createAdminConfig(command, mode)
  return {
    ...config,
    cacheDir: path.resolve(__dirname, 'node_modules/.vite-keylo-reference'),
    // 参考入口在 transformIndexHtml 中替换，依赖扫描须使用实际入口和路由。
    optimizeDeps: {
      ...config.optimizeDeps,
      entries: ['src/main.tsx', 'src/document-locale.ts', 'src/routes/**/*.tsx'],
    },
    plugins: [
      ...config.plugins,
      {
        name: 'reference-entry',
        transformIndexHtml: {
          order: 'pre' as const,
          handler: (html: string) => html.replace('/src/keylo-main.tsx', '/src/main.tsx'),
        },
      },
    ],
    resolve: {
      ...config.resolve,
      alias: {
        ...config.resolve.alias,
        ...(process.env.LIKANUG_CONSOLE_DEV_LITE === '1' && {
          '@/config/exports.gen': path.resolve(__dirname, 'src/config/exports.absent.ts'),
          '@/config/printing.gen': path.resolve(__dirname, 'src/config/printing.absent.ts'),
        }),
      },
    },
    server: { ...config.server, proxy: referenceApiProxy(mode) },
  }
})
