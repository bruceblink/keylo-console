/// <reference types="node" />

import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import process from 'node:process'

import { describe, expect, it, vi } from 'vitest'

import { KeyloClient } from './client'

type Reference = { $ref?: string }
type Schema = Reference & {
  type?: string
  required?: string[]
  properties?: Record<string, Schema>
  items?: Schema
  enum?: unknown[]
  const?: unknown
}
type Media = { schema: Schema; example?: unknown }
type Content = Reference & { content?: Partial<Record<string, Media>> }
type Parameter = Reference & { name?: string; in?: string; required?: boolean }
type Operation = {
  operationId: string
  parameters?: Parameter[]
  requestBody?: Content
  responses: Partial<Record<string, Content>>
  security?: Record<string, string[]>[]
}
type OpenApi = {
  openapi: string
  servers: { url: string }[]
  'x-implemented-operations': string[]
  paths: Record<string, Record<string, Operation>>
  components: {
    schemas: Record<string, Schema>
    responses: Record<string, Content>
    parameters: Record<string, Parameter>
    securitySchemes: Partial<Record<string, Parameter>>
  }
}
type Located = { path: string; method: string; operation: Operation }

const sibling = resolve(import.meta.dirname, '../../../../../Keylo/docs/design/keylo.openapi.json')
const specified = process.env.KEYLO_OPENAPI_FILE
const file = specified ?? (existsSync(sibling) ? sibling : undefined)
// 显式路径必须可读且为有效 JSON。仅在未指定路径且没有同级仓库时跳过。
const specification = file === undefined ? undefined : readSpecification(file)

function readSpecification(path: string): OpenApi {
  const value: unknown = JSON.parse(readFileSync(path, 'utf8'))
  if (
    !value ||
    typeof value !== 'object' ||
    !('openapi' in value) ||
    !('servers' in value) ||
    !('paths' in value) ||
    !('components' in value) ||
    !('x-implemented-operations' in value)
  ) {
    throw new Error('配对文件不是所需的 OpenAPI 文档')
  }
  return value as OpenApi
}

function spec(): OpenApi {
  if (!specification) {
    throw new Error('未提供配对 Keylo OpenAPI 文件')
  }
  return specification
}

function dereference<T extends Reference>(value: T): T {
  if (!value.$ref) {
    return value
  }
  const match = /^#\/components\/([^/]+)\/([^/]+)$/.exec(value.$ref)
  if (!match) {
    throw new Error('仅支持本地 OpenAPI 组件引用')
  }
  const components: Partial<Record<string, Partial<Record<string, Reference>>>> = spec().components
  const target = components[match[1]!]?.[match[2]!]
  if (!target || target.$ref) {
    throw new Error('OpenAPI 组件引用缺失或指向另一个引用')
  }
  return target as T
}

function operations(): Map<string, Located> {
  const result = new Map<string, Located>()
  const implemented = spec()['x-implemented-operations']
  for (const [path, methods] of Object.entries(spec().paths)) {
    for (const [method, operation] of Object.entries(methods)) {
      if (implemented.includes(operation.operationId)) {
        if (result.has(operation.operationId)) {
          throw new Error('OpenAPI 已实现操作标识重复')
        }
        result.set(operation.operationId, { path, method, operation })
      }
    }
  }
  return result
}

function located(id: string): Located {
  const operation = operations().get(id)
  if (!operation) {
    throw new Error(`OpenAPI 缺少已实现操作 ${id}`)
  }
  return operation
}

// 核对示例的结构和引用。完整响应还由真实客户端的 Schema 解析。
function checkExample(schema: Schema, value: unknown) {
  const resolved = dereference(schema)
  if (resolved.enum) {
    expect(resolved.enum).toContainEqual(value)
  }
  if ('const' in resolved) {
    expect(value).toEqual(resolved.const)
  }
  if (resolved.type === 'object') {
    expect(value).toBeTypeOf('object')
    expect(value).not.toBeNull()
    const object = value as Record<string, unknown>
    for (const key of resolved.required ?? []) {
      expect(object).toHaveProperty(key)
    }
    for (const [key, property] of Object.entries(resolved.properties ?? {})) {
      if (key in object) {
        checkExample(property, object[key])
      }
    }
  } else if (resolved.type === 'array') {
    expect(Array.isArray(value)).toBe(true)
    if (resolved.items && Array.isArray(value)) {
      for (const item of value) {
        checkExample(resolved.items, item)
      }
    }
  } else if (resolved.type === 'integer') {
    expect(Number.isInteger(value)).toBe(true)
  } else if (resolved.type) {
    expect(typeof value).toBe(resolved.type)
  }
}

function example(content: Content): unknown {
  const media = dereference(content).content?.['application/json']
  if (!media || !('example' in media)) {
    throw new Error('OpenAPI 缺少 JSON 示例')
  }
  checkExample(media.schema, media.example)
  return media.example
}

function request<T>(id: string): T {
  const body = located(id).operation.requestBody
  if (!body) {
    throw new Error('OpenAPI 缺少请求体')
  }
  return example(body) as T
}

type Turn = { id: string; status: number }

function scenario(turns: Turn[], rotateCsrf = false) {
  function responseData(turn: Turn, index: number): unknown {
    const response = located(turn.id).operation.responses[String(turn.status)]
    if (!response) {
      throw new Error('OpenAPI 缺少响应状态')
    }
    const data = example(response)
    // 使用规格示例中的令牌生成不同值，模拟每次会话变更后的轮换。
    if (rotateCsrf && data && typeof data === 'object' && 'csrf_token' in data) {
      return { ...data, csrf_token: `${String(data.csrf_token)}-${index}` }
    }
    return data
  }
  const calls: { url: RequestInfo | URL; init?: RequestInit }[] = []
  const fetcher = vi.fn<typeof fetch>(async (url, init) => {
    const turn = turns.at(calls.length)
    calls.push({ url, init })
    if (!turn) {
      throw new Error('收到额外请求')
    }
    const response = located(turn.id).operation.responses[String(turn.status)]
    if (!response) {
      throw new Error('OpenAPI 缺少响应状态')
    }
    if (turn.status === 204) {
      return new Response(null, { status: 204 })
    }
    return Response.json(responseData(turn, calls.length - 1), { status: turn.status })
  })

  function verifyCalls() {
    expect(calls).toHaveLength(turns.length)
    const base = spec().servers[0]?.url
    expect(base).toBe('/api/v1')
    let csrf: string | undefined
    for (const [index, turn] of turns.entries()) {
      const { path, method, operation } = located(turn.id)
      const call = calls[index]!
      const headers = new Headers(call.init?.headers)
      expect(call.url).toBe(`${base}${path}`)
      expect(call.init).toMatchObject({
        method: method.toUpperCase(),
        credentials: 'same-origin',
        mode: 'same-origin',
        redirect: 'error',
        cache: 'no-store',
      })
      expect(headers.get('Accept')).toBe('application/json')
      if (method !== 'get') {
        const origin = operation.parameters?.map(dereference).find((p) => p.name === 'Origin')
        expect(origin).toMatchObject({ in: 'header', required: true })
        expect(operation.security?.some((entry) => 'csrfToken' in entry)).toBe(true)
        const header = spec().components.securitySchemes.csrfToken?.name
        expect(header).toBeTruthy()
        expect(headers.get(header!)).toBe(csrf)
      }
      if (operation.requestBody) {
        expect(headers.get('Content-Type')).toBe('application/json')
        const body = call.init?.body
        if (typeof body !== 'string') {
          throw new Error('请求体必须是 JSON 字符串')
        }
        expect(JSON.parse(body)).toEqual(example(operation.requestBody))
      } else {
        expect(call.init?.body).toBeUndefined()
      }
      if (
        ['getBootstrap', 'login', 'verifyLogin', 'getSession', 'selectOrganization'].includes(
          turn.id,
        )
      ) {
        const value = responseData(turn, index) as { csrf_token?: string }
        if (value.csrf_token) {
          csrf = value.csrf_token
        }
      }
    }
  }
  return { client: new KeyloClient(fetcher), verifyCalls }
}

describe.skipIf(!specification)('配对 Keylo OpenAPI', () => {
  it('列出并定位全部已实现操作', () => {
    expect(spec().openapi).toMatch(/^3\./)
    const expected = [
      'getBootstrap',
      'install',
      'getSession',
      'login',
      'logout',
      'verifyLogin',
      'verifyStepUp',
      'selectOrganization',
    ]
    expect(new Set(spec()['x-implemented-operations'])).toEqual(new Set(expected))
    expect(new Set(operations().keys())).toEqual(new Set(expected))
  })

  it('按规格安装、登录、选择组织、复验并退出', async () => {
    const { client, verifyCalls } = scenario([
      { id: 'getBootstrap', status: 200 },
      { id: 'install', status: 201 },
      { id: 'login', status: 200 },
      { id: 'getSession', status: 200 },
      { id: 'selectOrganization', status: 200 },
      { id: 'verifyStepUp', status: 200 },
      { id: 'logout', status: 204 },
    ])
    await expect(client.bootstrap()).resolves.toEqual(
      example(located('getBootstrap').operation.responses['200']!),
    )
    await expect(client.install(request('install'))).resolves.toEqual(
      example(located('install').operation.responses['201']!),
    )
    const login = await client.login(request('login'))
    expect(login).toEqual({
      kind: 'session',
      session: example(located('login').operation.responses['200']!),
    })
    await expect(client.session()).resolves.toEqual(
      example(located('getSession').operation.responses['200']!),
    )
    const selection = request<{ organization_id: string }>('selectOrganization')
    await expect(client.selectOrganization(selection.organization_id)).resolves.toEqual(
      example(located('selectOrganization').operation.responses['200']!),
    )
    const stepUp = request<{ verification_id: string; code: string }>('verifyStepUp')
    const proof = example(located('verifyStepUp').operation.responses['200']!) as { proof: string }
    await expect(client.stepUp(stepUp.verification_id, stepUp.code)).resolves.toBe(proof.proof)
    expect(dereference(located('logout').operation.responses['204']!).content).toBeUndefined()
    await expect(client.logout()).resolves.toBeUndefined()
    await expect(client.logout()).rejects.toMatchObject({ code: 'missing_csrf' })
    verifyCalls()
  })

  it('处理登录需要验证的响应并完成验证', async () => {
    const { client, verifyCalls } = scenario([
      { id: 'getBootstrap', status: 200 },
      { id: 'login', status: 202 },
      { id: 'verifyLogin', status: 200 },
      { id: 'logout', status: 204 },
    ])
    await client.bootstrap()
    const pending = example(located('login').operation.responses['202']!) as {
      verification_id: string
    }
    await expect(client.login(request('login'))).resolves.toEqual({
      kind: 'verification',
      ...pending,
    })
    const verification = request<{ verification_id: string; code: string }>('verifyLogin')
    expect(verification.verification_id).toBe(pending.verification_id)
    await expect(
      client.verifyLogin(verification.verification_id, verification.code),
    ).resolves.toEqual(example(located('verifyLogin').operation.responses['200']!))
    await expect(client.logout()).resolves.toBeUndefined()
    verifyCalls()
  })

  it('会话读取和组织切换后使用最新防伪令牌', async () => {
    const { client, verifyCalls } = scenario(
      [
        { id: 'getBootstrap', status: 200 },
        { id: 'login', status: 200 },
        { id: 'getSession', status: 200 },
        { id: 'selectOrganization', status: 200 },
        { id: 'verifyStepUp', status: 200 },
        { id: 'logout', status: 204 },
      ],
      true,
    )
    const bootstrap = await client.bootstrap()
    await client.login(request('login'))
    const session = await client.session()
    expect(session.csrf_token).not.toBe(bootstrap.csrf_token)
    const selection = request<{ organization_id: string }>('selectOrganization')
    const selected = await client.selectOrganization(selection.organization_id)
    expect(selected.csrf_token).not.toBe(session.csrf_token)
    const stepUp = request<{ verification_id: string; code: string }>('verifyStepUp')
    await client.stepUp(stepUp.verification_id, stepUp.code)
    await client.logout()
    verifyCalls()
  })
})
