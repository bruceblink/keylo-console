import assert from 'node:assert/strict'
import test from 'node:test'

import { keyloApiProxy } from './keylo-proxy.ts'

void test('产品代理只转发原始 Keylo API 路径', () => {
  const [pattern, options] = Object.entries(keyloApiProxy('http://127.0.0.1:2345'))[0]!
  const matches = new RegExp(pattern)

  for (const url of ['/api/v1', '/api/v1?x=1', '/api/v1/auth/session']) {
    assert.equal(matches.test(url), true)
  }
  for (const url of ['/api/auth', '/api/rpc/admin', '/api/v10', '/other/api/v1']) {
    assert.equal(matches.test(url), false)
  }
  assert.equal(options.target, 'http://127.0.0.1:2345')
  assert.equal('rewrite' in options, false)
  assert.equal('configure' in options, false)
})

void test('产品代理拒绝包含凭据、路径、查询或片段的来源', () => {
  for (const origin of [
    'not a URL',
    'ftp://localhost',
    'http://example@localhost',
    'http://localhost/api',
    'http://localhost?query=1',
    'http://localhost#fragment',
  ]) {
    assert.throws(() => keyloApiProxy(origin), { message: /KEYLO_API_ORIGIN/ })
  }
  assert.equal(Object.values(keyloApiProxy('https://localhost/'))[0]!.target, 'https://localhost')
})
