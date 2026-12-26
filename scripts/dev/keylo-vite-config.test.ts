import assert from 'node:assert/strict'
import { basename } from 'node:path'
import test from 'node:test'

import productConfig from '../../apps/admin/vite.config.ts'
import referenceConfig from '../../apps/admin/vite.reference.config.ts'
import { resolveDevScript } from './dev-services.ts'
import { resolveDevTarget } from './start.ts'

void test('前后台默认使用产品，旧环境和参数须显式选择', () => {
  assert.deepEqual(resolveDevTarget('', []), { background: false, target: 'admin', args: [] })
  assert.deepEqual(resolveDevTarget('up', []), { background: true, target: 'admin', args: [] })
  assert.deepEqual(resolveDevTarget('all', []), { background: false, target: 'all', args: [] })
  assert.deepEqual(resolveDevTarget('up', ['all']), { background: true, target: 'all', args: [] })
  assert.deepEqual(resolveDevTarget('up', ['lite']), { background: true, target: 'lite', args: [] })
  assert.deepEqual(resolveDevTarget('--host', ['localhost']), {
    background: false,
    target: 'admin',
    args: ['--host', 'localhost'],
  })
  assert.deepEqual(resolveDevTarget('admin', ['--', '--port', '5173']), {
    background: false,
    target: 'admin',
    args: ['--', '--port', '5173'],
  })
  assert.equal(resolveDevTarget('up', ['api']), undefined)
  assert.equal(resolveDevTarget('up', ['lite', '--reset']), undefined)
})

void test('仅联合开发的管理台使用参考命令', () => {
  const admin = { name: 'admin', packageName: 'admin' }
  const api = { name: 'api', packageName: 'api' }
  assert.equal(resolveDevScript(admin, false), 'dev')
  assert.equal(resolveDevScript(admin, true), 'dev:reference')
  assert.equal(resolveDevScript(api, false), 'dev')
  assert.equal(resolveDevScript(api, true), 'dev')
})

void test('参考配置拒绝生产构建和预览', () => {
  assert.equal(typeof referenceConfig, 'function')
  if (typeof referenceConfig !== 'function') {
    throw new Error('参考配置必须根据启动命令选择配置')
  }
  assert.throws(
    () => referenceConfig({ command: 'build', mode: 'production', isPreview: false }),
    /参考配置只支持开发服务/,
  )
  assert.throws(
    () => referenceConfig({ command: 'serve', mode: 'production', isPreview: true }),
    /参考配置只支持开发服务/,
  )
})

void test('产品使用固定端口并与参考服务隔离缓存', () => {
  if (typeof productConfig !== 'function' || typeof referenceConfig !== 'function') {
    throw new Error('Vite 配置必须根据启动命令选择配置')
  }
  const env = { command: 'serve' as const, mode: 'development', isPreview: false }
  const product = productConfig(env)
  const reference = referenceConfig(env)
  assert.ok(product.server)
  assert.equal(product.server.port, 5173)
  assert.equal(product.server.strictPort, true)
  assert.ok(product.preview)
  assert.equal(product.preview.port, 5173)
  assert.equal(product.preview.strictPort, true)
  assert.deepEqual(product.preview.proxy, product.server.proxy)
  const proxyPatterns = Object.keys(product.preview.proxy ?? {}).map((key) => new RegExp(key))
  assert.ok(proxyPatterns.some((pattern) => pattern.test('/api/v1/session')))
  assert.ok(!proxyPatterns.some((pattern) => pattern.test('/api/rpc/admin')))
  assert.equal(basename(product.cacheDir ?? ''), '.vite-keylo-console')
  assert.equal(basename(reference.cacheDir ?? ''), '.vite-keylo-reference')
  for (const mode of ['keylo-contract', 'keylo-check']) {
    const config = productConfig({ ...env, mode })
    assert.equal(config.cacheDir, product.cacheDir)
    assert.ok(config.server)
    assert.equal(config.server.port, 5173)
    assert.equal(config.server.strictPort, true)
  }
  assert.equal(
    basename(productConfig({ ...env, mode: 'other' }).cacheDir ?? ''),
    '.vite-keylo-console',
  )
})
