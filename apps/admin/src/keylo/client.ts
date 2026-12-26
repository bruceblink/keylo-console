import { z } from 'zod'

import { readAttachment } from './attachment'
import { BusinessClient } from './business-client'
import {
  KeyloError,
  localError,
  operationKey,
  organizationPath,
  queryString,
  segment,
  strongEtag,
} from './business-client-support'
export { KeyloError } from './business-client-support'

import {
  acceptedInvitationSchema,
  auditPageSchema,
  bootstrapSchema,
  errorSchema,
  installationResultSchema,
  invitationSchema,
  memberPageSchema,
  memberRolesSchema,
  operationSchema,
  pendingSchema,
  proofSchema,
  rolePageSchema,
  selectedSessionSchema,
  sessionSchema,
  type AcceptInvitationRequest,
  type AuditParams,
  type InstallationRequest,
  type InvitationRequest,
  type LoginRequest,
  type PageParams,
  type ReplaceRolesRequest,
} from './contracts'

/** 同源请求只使用内存中的防伪令牌；会话 Cookie 由浏览器管理。 */
export class KeyloClient extends BusinessClient {
  private csrf: string | undefined

  constructor(private readonly fetcher: typeof fetch = (...args) => fetch(...args)) {
    super()
  }

  clear() {
    this.csrf = undefined
  }

  protected override async request<T>(
    path: string,
    schema: z.ZodType<T>,
    method = 'GET',
    body?: unknown,
    timeout = 45000,
    statuses: readonly number[] = [200],
    options: { headers?: Record<string, string>; signal?: AbortSignal } = {},
  ): Promise<{ status: number; data: T; headers: Headers }> {
    return this.send(
      path,
      method,
      body,
      timeout,
      statuses,
      options,
      'application/json',
      async (response) => {
        const parsed = schema.safeParse(
          response.status === 204 ? undefined : await response.json().catch(() => null),
        )
        if (!parsed.success) {
          throw localError('invalid_response')
        }
        return parsed.data
      },
    )
  }

  protected override async download(path: string, signal?: AbortSignal) {
    const { data } = await this.send(
      path,
      'GET',
      undefined,
      45000,
      [200],
      { signal },
      'application/octet-stream',
      readAttachment,
    )
    return data
  }

  private async send<T>(
    path: string,
    method: string,
    body: unknown,
    timeout: number,
    statuses: readonly number[],
    options: { headers?: Record<string, string>; signal?: AbortSignal },
    accept: string,
    parse: (response: Response) => Promise<T>,
  ): Promise<{ status: number; data: T; headers: Headers }> {
    const headers = new Headers({ Accept: accept })
    for (const [key, value] of Object.entries(options.headers ?? {})) {
      headers.set(key, value)
    }
    if (body !== undefined) {
      headers.set('Content-Type', 'application/json')
    }
    if (method !== 'GET') {
      if (!this.csrf) {
        throw localError('missing_csrf')
      }
      headers.set('X-CSRF-Token', this.csrf)
    }
    const controller = new AbortController()
    const abort = () => controller.abort(options.signal?.reason)
    options.signal?.throwIfAborted()
    options.signal?.addEventListener('abort', abort, { once: true })
    const timer = setTimeout(() => controller.abort(), timeout)
    try {
      let response: Response
      try {
        response = await this.fetcher(`/api/v1${path}`, {
          method,
          headers,
          credentials: 'same-origin',
          mode: 'same-origin',
          redirect: 'error',
          cache: 'no-store',
          signal: controller.signal,
          ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        })
      } catch {
        options.signal?.throwIfAborted()
        throw localError(controller.signal.aborted ? 'timeout' : 'network_error')
      }
      if (!response.ok) {
        const payload = errorSchema.safeParse(await response.json().catch(() => null))
        options.signal?.throwIfAborted()
        const seconds = response.headers.get('Retry-After')
        const retryAfter = seconds && /^\d+$/.test(seconds) ? Number(seconds) : undefined
        const headerId = response.headers.get('x-request-id') ?? ''
        throw new KeyloError(
          response.status,
          payload.success
            ? payload.data
            : {
                code: 'invalid_response',
                message: '',
                request_id: /^[a-zA-Z0-9_-]{1,128}$/.test(headerId) ? headerId : '',
              },
          retryAfter,
        )
      }
      if (!statuses.includes(response.status)) {
        throw localError('invalid_response')
      }
      try {
        const data = await parse(response)
        options.signal?.throwIfAborted()
        if (controller.signal.aborted) {
          throw localError('timeout')
        }
        return { status: response.status, data, headers: response.headers }
      } catch (error) {
        options.signal?.throwIfAborted()
        if (controller.signal.aborted) {
          throw localError('timeout')
        }
        if (error instanceof KeyloError) {
          throw error
        }
        throw localError('invalid_response')
      }
    } finally {
      clearTimeout(timer)
      options.signal?.removeEventListener('abort', abort)
    }
  }

  async bootstrap() {
    const { data } = await this.request('/bootstrap', bootstrapSchema)
    this.csrf = data.csrf_token
    return data
  }

  getBootstrap() {
    return this.bootstrap()
  }

  async install(input: InstallationRequest) {
    const { data } = await this.request(
      '/installation',
      installationResultSchema,
      'POST',
      input,
      60000,
      [201],
    )
    return data
  }

  async login(input: LoginRequest) {
    const { status, data } = await this.request(
      '/session',
      z.union([sessionSchema, pendingSchema]),
      'POST',
      input,
      45000,
      [200, 202],
    )
    if (status === 202) {
      if (!('verification_id' in data)) {
        throw localError('invalid_response')
      }
      return { kind: 'verification' as const, ...data }
    }
    if (!('user' in data)) {
      throw localError('invalid_response')
    }
    this.csrf = data.csrf_token
    return { kind: 'session' as const, session: data }
  }

  async verifyLogin(verification_id: string, code: string) {
    const { data } = await this.request('/session/verification', sessionSchema, 'POST', {
      verification_id,
      code,
    })
    this.csrf = data.csrf_token
    return data
  }

  async session() {
    const { data } = await this.request('/session', sessionSchema)
    this.csrf = data.csrf_token
    return data
  }

  getSession() {
    return this.session()
  }

  async selectOrganization(organization_id: string) {
    const { data } = await this.request('/session/organization', selectedSessionSchema, 'PUT', {
      organization_id,
    })
    this.csrf = data.csrf_token
    return data
  }

  async stepUp(verification_id: string, code: string) {
    const { data } = await this.request('/session/step-up', proofSchema, 'POST', {
      verification_id,
      code,
    })
    return data.proof
  }

  verifyStepUp(verification_id: string, code: string) {
    return this.stepUp(verification_id, code)
  }

  async logout() {
    await this.request('/session', z.undefined(), 'DELETE', undefined, 45000, [204])
    this.clear()
  }

  async listOrganizationMembers(org: string, params: PageParams, signal?: AbortSignal) {
    const { data } = await this.request(
      `${organizationPath(org)}/members${queryString(params)}`,
      memberPageSchema,
      'GET',
      undefined,
      45000,
      [200],
      { signal },
    )
    return data
  }

  async listOrganizationRoles(org: string, params: PageParams, signal?: AbortSignal) {
    const { data } = await this.request(
      `${organizationPath(org)}/roles${queryString(params)}`,
      rolePageSchema,
      'GET',
      undefined,
      45000,
      [200],
      { signal },
    )
    return data
  }

  async getMemberRoles(org: string, member: string, signal?: AbortSignal) {
    const { data, headers } = await this.request(
      `${organizationPath(org)}/members/${segment(member)}/roles`,
      memberRolesSchema,
      'GET',
      undefined,
      45000,
      [200],
      { signal },
    )
    if (data.member_id !== member) {
      throw localError('invalid_response')
    }
    return { data, etag: strongEtag(headers) }
  }

  async replaceMemberRoles(
    org: string,
    member: string,
    input: ReplaceRolesRequest,
    etag: string,
    operationId: string,
    proof?: string,
  ) {
    if (!/^"[0-9a-f]{64}"$/.test(etag)) {
      throw localError('invalid_etag')
    }
    const { data, headers } = await this.request(
      `${organizationPath(org)}/members/${segment(member)}/roles`,
      memberRolesSchema,
      'PUT',
      input,
      45000,
      [200],
      {
        headers: {
          'If-Match': etag,
          'Idempotency-Key': operationKey(operationId),
          ...(proof ? { 'X-Step-Up-Proof': proof } : {}),
        },
      },
    )
    if (data.member_id !== member) {
      throw localError('invalid_response')
    }
    return { data, etag: strongEtag(headers) }
  }

  async inviteMember(org: string, input: InvitationRequest, operationId: string, proof?: string) {
    const { data } = await this.request(
      `${organizationPath(org)}/invitations`,
      invitationSchema,
      'POST',
      input,
      45000,
      [201],
      {
        headers: {
          'Idempotency-Key': operationKey(operationId),
          ...(proof ? { 'X-Step-Up-Proof': proof } : {}),
        },
      },
    )
    return data
  }

  async acceptInvitation(input: AcceptInvitationRequest) {
    const { data } = await this.request(
      '/invitations/accept',
      acceptedInvitationSchema,
      'POST',
      input,
      45000,
      [201],
    )
    return data
  }

  async getOperation(operationId: string, signal?: AbortSignal) {
    const { data } = await this.request(
      `/operations/${segment(operationKey(operationId))}`,
      operationSchema,
      'GET',
      undefined,
      45000,
      [200],
      { signal },
    )
    if (data.operation_id !== operationId) {
      throw localError('invalid_response')
    }
    return data
  }

  async listOrganizationAuditEvents(org: string, params: AuditParams, signal?: AbortSignal) {
    const { data } = await this.request(
      `${organizationPath(org)}/audit-events${queryString(params)}`,
      auditPageSchema,
      'GET',
      undefined,
      45000,
      [200],
      { signal },
    )
    if (data.items.some((event) => event.organization_id !== org)) {
      throw localError('invalid_response')
    }
    return data
  }
}

/** 只对服务明确说明尚未执行的原写入复验一次；取消或失败不会重放。 */
export async function withStepUp<T>(
  write: (proof?: string) => Promise<T>,
  verify: (id: string) => Promise<string>,
): Promise<T> {
  try {
    return await write(undefined)
  } catch (error) {
    if (
      !(error instanceof KeyloError) ||
      error.status !== 428 ||
      error.code !== 'step_up_required' ||
      !error.verification_id
    ) {
      throw error
    }
    const proof = await verify(error.verification_id)
    return write(proof)
  }
}

export const keyloClient = new KeyloClient()
