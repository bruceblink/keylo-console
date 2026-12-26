import { existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import babel from '@rolldown/plugin-babel'
import tailwindcss from '@tailwindcss/vite'
import { tanstackRouter } from '@tanstack/router-plugin/vite'
import react, { reactCompilerPreset } from '@vitejs/plugin-react'
import { defineConfig, loadEnv, type Plugin } from 'vite-plus'

import { keyloApiProxy } from '../../scripts/dev/keylo-proxy.ts'
import { adminParaglidePlugin } from './project.inlang/paraglide.config.ts'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

/** 产品和独立参考环境共用界面编译配置。 */
export function createAdminConfig(command: 'serve' | 'build', mode: string) {
  const { KEYLO_API_ORIGIN = 'http://127.0.0.1:2345' } = loadEnv(
    mode,
    path.resolve(__dirname, '../..'),
    'KEYLO_API_ORIGIN',
  )
  const apiProxy = command === 'serve' ? keyloApiProxy(KEYLO_API_ORIGIN) : undefined
  // 生产构建按消息拆分以便摇树优化，使用独立目录避免覆盖开发和类型检查的产物。
  const productionMessages =
    command === 'build' ? path.resolve(__dirname, '.paraglide-build') : undefined
  const compilerPreset = reactCompilerPreset()
  // 生成的消息模块没有 React 组件，无需通过 Babel 和 React Compiler。
  compilerPreset.rolldown.filter = {
    ...compilerPreset.rolldown.filter,
    id: { exclude: /[/\\](?:paraglide|\.paraglide-build)[/\\]/ },
  }

  return {
    cacheDir: path.resolve(__dirname, 'node_modules/.vite-keylo-console'),
    plugins: [
      adminParaglidePlugin(productionMessages),
      tanstackRouter({
        target: 'react',
        autoCodeSplitting: true,
      }),
      react(),
      // Vite+ 与 Babel 插件发布各自的 Rolldown 声明，接口一致但 tsc 比较递归类型时超出深度。
      babel({ presets: [compilerPreset] }) as Promise<Plugin>,
      tailwindcss(),
    ],
    resolve: {
      alias: {
        ...(productionMessages && { '@/paraglide': productionMessages }),
        '@': path.resolve(__dirname, './src'),
      },
    },
    // 助手及常用重型依赖按需加载或预优化，避免首次打开路由时开发服务器重载页面。
    optimizeDeps: {
      include: [
        ...(existsSync(path.join(__dirname, 'src/config/ai.installed.ts'))
          ? ['@ai-sdk/react', 'ai', 'streamdown']
          : []),
        'recharts',
        '@tanstack/react-table',
        'lucide-react',
        'cmdk',
      ],
    },
    build: {
      rolldownOptions: {
        output: {
          manualChunks(id: string) {
            if (!id.includes('node_modules')) {
              return
            }
            if (
              /[/\\]node_modules[/\\](?:\.pnpm[/\\][^/\\]+[/\\]node_modules[/\\])?(?:react|react-dom|scheduler)[/\\]/.test(
                id,
              )
            ) {
              return 'vendor-react'
            }
            if (
              /[/\\]node_modules[/\\](?:\.pnpm[/\\][^/\\]+[/\\]node_modules[/\\])?@tanstack[/\\]/.test(
                id,
              )
            ) {
              return 'vendor-tanstack'
            }
            if (
              /[/\\]node_modules[/\\](?:\.pnpm[/\\][^/\\]+[/\\]node_modules[/\\])?zod[/\\]/.test(id)
            ) {
              return 'vendor-zod'
            }
          },
        },
      },
    },
    server: {
      port: 5173,
      strictPort: true,
      proxy: apiProxy,
    },
    preview: {
      port: 5173,
      strictPort: true,
      proxy: apiProxy,
    },
  }
}

export default defineConfig(({ command, mode }) => createAdminConfig(command, mode))
