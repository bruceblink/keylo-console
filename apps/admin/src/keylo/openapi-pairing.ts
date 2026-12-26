/// <reference types="node" />

import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import process from 'node:process'

import { expect, vi } from 'vitest'

import { KeyloClient } from './client'

type Reference = { $ref?: string }
type Schema = Reference & {
  type?: string
  required?: string[]
  properties?: Record<string, Schema>
  items?: Schema
  enum?: unknown[]
  const?: unknown
  pattern?: string
  minLength?: number
  maxLength?: number
  minimum?: number
  maximum?: number
  uniqueItems?: boolean
}
type Media = {
  schema: Schema
  example?: unknown
  examples?: Record<string, { value: unknown }>
}
type Content = Reference & {
  content?: Partial<Record<string, Media>>
  headers?: Record<string, { required?: boolean; schema: Schema }>
}
type Parameter = Reference & { name?: string; in?: string; required?: boolean; schema?: Schema }
type Operation = {
  operationId: string
  parameters?: Parameter[]
  requestBody?: Content
  responses: Partial<Record<string, Content>>
  security?: Record<string, string[]>[]
  'x-access-scope'?: string
  'x-required-permission'?: string
}
type OpenApi = {
  openapi: string
  info: { version: string }
  servers: { url: string }[]
  'x-implemented-operations': string[]
  paths: Record<string, Record<string, Operation | Parameter[]>>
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
export const specification = file === undefined ? undefined : readSpecification(file)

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

export function spec(): OpenApi {
  if (!specification) {
    throw new Error('未提供配对 Keylo OpenAPI 文件')
  }
  return specification
}

export function dereference<T extends Reference>(value: T): T {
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

export function operations(): Map<string, Located> {
  const result = new Map<string, Located>()
  const implemented = spec()['x-implemented-operations']
  for (const [path, methods] of Object.entries(spec().paths)) {
    for (const [method, operation] of Object.entries(methods)) {
      if (Array.isArray(operation)) {
        continue
      }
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

export function located(id: string): Located {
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
  if (typeof value === 'string') {
    if (resolved.pattern) {
      expect(value).toMatch(new RegExp(resolved.pattern))
    }
    if (resolved.minLength !== undefined) {
      expect(value.length).toBeGreaterThanOrEqual(resolved.minLength)
    }
    if (resolved.maxLength !== undefined) {
      expect(value.length).toBeLessThanOrEqual(resolved.maxLength)
    }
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
    if (resolved.uniqueItems && Array.isArray(value)) {
      expect(new Set(value.map((item) => JSON.stringify(item))).size).toBe(value.length)
    }
    if (resolved.items && Array.isArray(value)) {
      for (const item of value) {
        checkExample(resolved.items, item)
      }
    }
  } else if (resolved.type === 'integer') {
    expect(Number.isInteger(value)).toBe(true)
    if (typeof value === 'number' && resolved.minimum !== undefined) {
      expect(value).toBeGreaterThanOrEqual(resolved.minimum)
    }
    if (typeof value === 'number' && resolved.maximum !== undefined) {
      expect(value).toBeLessThanOrEqual(resolved.maximum)
    }
  } else if (resolved.type) {
    expect(typeof value).toBe(resolved.type)
  }
}

export function example(content: Content, name?: string): unknown {
  const media = dereference(content).content?.['application/json']
  if (!media || (name === undefined ? !('example' in media) : !media.examples?.[name])) {
    throw new Error('OpenAPI 缺少 JSON 示例')
  }
  const value = name === undefined ? media.example : media.examples?.[name]?.value
  checkExample(media.schema, value)
  return value
}

export function request<T>(id: string): T {
  const body = located(id).operation.requestBody
  if (!body) {
    throw new Error('OpenAPI 缺少请求体')
  }
  return example(body) as T
}

type Turn = {
  id: string
  status: number
  pathParams?: Record<string, string>
  query?: Record<string, string>
  headers?: Record<string, string>
  responseHeaders?: Record<string, string>
  exampleName?: string
  attachment?: { filename: string; content: string }
}

function responseData(turn: Turn, index: number, rotateCsrf: boolean): unknown {
  const response = located(turn.id).operation.responses[String(turn.status)]
  if (!response) {
    throw new Error('OpenAPI 缺少响应状态')
  }
  const data = example(response, turn.exampleName)
  // 使用规格示例中的令牌生成不同值，模拟每次会话变更后的轮换。
  if (rotateCsrf && data && typeof data === 'object' && 'csrf_token' in data) {
    return { ...data, csrf_token: `${String(data.csrf_token)}-${index}` }
  }
  return data
}

type Call = { url: RequestInfo | URL; init?: RequestInit }

export function scenario(turns: Turn[], rotateCsrf = false) {
  const calls: Call[] = []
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
    if (turn.attachment) {
      const media = dereference(response).content?.['application/octet-stream']
      expect(media?.schema.type).toBe('string')
      return new Response(turn.attachment.content, {
        status: turn.status,
        headers: {
          'Content-Type': 'application/octet-stream',
          'Content-Disposition':
            "attachment; filename*=UTF-8''" + encodeURIComponent(turn.attachment.filename),
          'Cache-Control': 'no-store',
          'X-Content-Type-Options': 'nosniff',
        },
      })
    }
    return Response.json(responseData(turn, calls.length - 1, rotateCsrf), {
      status: turn.status,
      headers: turn.responseHeaders,
    })
  })

  return {
    client: new KeyloClient(fetcher),
    verifyCalls: () => verifyCalls(turns, calls, rotateCsrf),
  }
}

function verifyTarget(turn: Turn, call: Call) {
  const { path, operation } = located(turn.id)
  const base = spec().servers[0]?.url
  expect(base).toBe('/api/v1')
  const expectedPath = path.replace(/\{([^}]+)\}/g, (_, key: string) => {
    const pathParameters = spec().paths[path]?.parameters
    const parameter = Array.isArray(pathParameters)
      ? pathParameters.map(dereference).find((p) => p.in === 'path' && p.name === key)
      : undefined
    expect(parameter?.required).toBe(true)
    const value = turn.pathParams?.[key]
    if (value === undefined) {
      throw new Error(`缺少路径参数 ${key}`)
    }
    if (parameter?.schema) {
      checkExample(parameter.schema, value)
    }
    return encodeURIComponent(value)
  })
  const url = new URL(
    call.url instanceof Request ? call.url.url : call.url,
    'https://console.example',
  )
  expect(url.origin).toBe('https://console.example')
  expect(url.pathname).toBe(`${base}${expectedPath}`)
  const byName = ([a]: [string, string], [b]: [string, string]) => a.localeCompare(b)
  expect([...url.searchParams.entries()].sort(byName)).toEqual(
    Object.entries(turn.query ?? {}).sort(byName),
  )
  const queryNames = operation.parameters?.map(dereference).filter((p) => p.in === 'query') ?? []
  for (const name of Object.keys(turn.query ?? {})) {
    const parameter = queryNames.find((p) => p.name === name)
    expect(parameter).toBeDefined()
    if (parameter?.schema) {
      const value = turn.query![name]!
      const schema = dereference(parameter.schema)
      checkExample(schema, schema.type === 'integer' ? Number(value) : value)
    }
  }
}

function verifyRequest(turn: Turn, call: Call, csrf: string | undefined) {
  const { method, operation } = located(turn.id)
  const headers = new Headers(call.init?.headers)
  expect(call.init).toMatchObject({
    method: method.toUpperCase(),
    credentials: 'same-origin',
    mode: 'same-origin',
    redirect: 'error',
    cache: 'no-store',
  })
  expect(headers.get('Accept')).toBe(
    turn.attachment ? 'application/octet-stream' : 'application/json',
  )
  for (const name of ['If-Match', 'Idempotency-Key', 'X-Step-Up-Proof']) {
    expect(headers.get(name)).toBe(turn.headers?.[name] ?? null)
  }
  for (const [name, value] of Object.entries(turn.headers ?? {})) {
    const parameter = operation.parameters?.map(dereference).find((p) => p.name === name)
    expect(parameter).toMatchObject({ in: 'header' })
    expect(headers.get(name)).toBe(value)
    if (parameter?.schema) {
      checkExample(parameter.schema, value)
    }
  }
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
}

function verifyCalls(turns: Turn[], calls: Call[], rotateCsrf: boolean) {
  expect(calls).toHaveLength(turns.length)
  let csrf: string | undefined
  for (const [index, turn] of turns.entries()) {
    const call = calls[index]!
    verifyTarget(turn, call)
    verifyRequest(turn, call, csrf)
    if (
      ['getBootstrap', 'login', 'verifyLogin', 'getSession', 'selectOrganization'].includes(turn.id)
    ) {
      const value = responseData(turn, index, rotateCsrf) as { csrf_token?: string }
      if (value.csrf_token) {
        csrf = value.csrf_token
      }
    }
  }
}
