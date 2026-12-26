import { type Request } from '@playwright/test'

import { ContractServer, failure, type Reply } from './contract-server'

export const orgPermissions = [
  'organization.audit.read',
  'organization.invitations.create',
  'organization.members.read',
  'organization.members.roles.read',
  'organization.members.roles.write',
  'organization.roles.read',
]
export const orgPath = '/organizations/org-first'
export const memberPath = `${orgPath}/members/member-one/roles`
export const etag = `"${'a'.repeat(64)}"`
export const nextEtag = `"${'b'.repeat(64)}"`
export const memberRole = {
  id: 'keylo-console-org-member',
  name: 'organization_member',
  permissions: [],
  grantable: true,
  removable: true,
}
export const adminRole = {
  id: 'keylo-console-org-admin',
  name: 'organization_admin',
  permissions: orgPermissions,
  grantable: true,
  removable: true,
}
const members = [
  { id: 'member-one', user_id: 'user-member', name: 'Example member', status: 'active' },
  { id: 'member-two', user_id: 'user-protected', name: 'Protected member', status: 'active' },
]

export function pageOf<T>(items: T[]) {
  return {
    items,
    pagination: { page: 1, page_size: 20, total: items.length, total_pages: items.length ? 1 : 0 },
  }
}

function paginate<T>(items: T[], url: URL) {
  const page = Number(url.searchParams.get('page') ?? 1)
  const size = Number(url.searchParams.get('page_size') ?? 20)
  return {
    items: items.slice((page - 1) * size, page * size),
    pagination: {
      page,
      page_size: size,
      total: items.length,
      total_pages: Math.ceil(items.length / size),
    },
  }
}

type Write = { path: string; key: string; match?: string; proof?: string; body: unknown }

// 仅模拟组织接口。写入记录保留在测试内，用于核对复验和回执的请求约定。
export class OrgContractServer extends ContractServer {
  permissions = [...orgPermissions]
  modules = ['organization-management']
  writes: Write[] = []
  reads: string[] = []
  stepUp = false
  writeStatus?: number
  writeCode?: string
  receiptStatus: 'completed' | 'failed' | 'expired' | 'missing' | 'processing' | 'unavailable' =
    'completed'
  receiptDelivery?: 'sent' | 'failed'
  receiptLimited = false
  delivery: 'sent' | 'failed' = 'sent'
  acceptFailure?: 'invitation_unavailable' | 'account_exists'
  largeLists = false
  readFailure?: { path: string; status: number; code: string }
  roleIds = [memberRole.id]
  protectedMemberRoleIds = [memberRole.id]
  version = etag
  private verified = false

  override session() {
    const session = super.session()
    return {
      ...session,
      permissions: this.selected === 'org-first' ? this.permissions : [],
      csrf_token: `csrf-${this.selected}`,
    }
  }

  override bootstrap() {
    return { ...super.bootstrap(), modules: this.modules }
  }

  private roles(member: string) {
    return {
      member_id: member,
      role_ids: member === 'member-one' ? this.roleIds : this.protectedMemberRoleIds,
      has_protected_roles: member === 'member-two',
      protected_roles: [],
    }
  }

  private write(request: Request): Reply {
    const headers = request.headers()
    const path = new URL(request.url()).pathname
    const record = {
      path,
      key: headers['idempotency-key'],
      match: headers['if-match'],
      proof: headers['x-step-up-proof'],
      body: request.postDataJSON(),
    }
    this.writes.push(record)
    if (!record.key || (request.method() === 'PUT' && !record.match)) {
      this.unexpected.push('组织写入缺少操作 ID 或版本')
      return failure(400, 'validation_failed')
    }
    if (this.stepUp && !record.proof) {
      return failure(428, 'step_up_required', { verification_id: 'verify-org' })
    }
    if (this.stepUp && (!this.verified || record.proof !== 'org-proof')) {
      this.unexpected.push('组织写入复验证明无效')
      return failure(403, 'permission_denied')
    }
    this.verified = false
    if (this.writeStatus === 412) {
      this.version = nextEtag
    }
    if (this.writeStatus) {
      return failure(this.writeStatus, this.writeCode ?? 'conflict')
    }
    if (request.method() === 'POST') {
      const { recipient } = record.body as { recipient: string }
      return {
        status: 201,
        json: {
          id: 'invite-one',
          recipient,
          expires_at: '2027-12-27T12:00:00Z',
          delivery_status: this.delivery,
        },
      }
    }
    const member = path.includes('/member-two/') ? 'member-two' : 'member-one'
    const ids = (record.body as { role_ids: string[] }).role_ids
    if (member === 'member-two') {
      this.protectedMemberRoleIds = ids
    } else {
      this.roleIds = ids
    }
    this.version = nextEtag
    return { status: 200, json: this.roles(member), headers: { ETag: this.version } }
  }

  protected override defaultReply(key: string, request: Request): Reply {
    const url = new URL(request.url())
    const path = url.pathname.replace('/api/v1', '')
    const reply = this.operationReply(path)
    if (reply) {
      return reply
    }
    if (!path.startsWith('/organizations/')) {
      return super.defaultReply(key, request)
    }
    return this.organizationReply(key, request, path, url)
  }

  private operationReply(path: string): Reply | undefined {
    if (path === '/session/step-up') {
      this.verified = true
      return { status: 200, json: { proof: 'org-proof', expires_in: 300 } }
    }
    if (path === '/invitations/accept') {
      return this.acceptFailure
        ? failure(this.acceptFailure === 'account_exists' ? 409 : 403, this.acceptFailure)
        : {
            status: 201,
            json: { organization_id: 'org-first', member_id: 'member-one', user_id: 'user-member' },
          }
    }
    if (path.startsWith('/operations/')) {
      this.reads.push(path)
      const operation_id = path.slice('/operations/'.length)
      if (this.receiptLimited) {
        return failure(429, 'rate_limited')
      }
      if (this.receiptStatus === 'expired') {
        return failure(410, 'expired')
      }
      if (this.receiptStatus === 'missing') {
        return failure(404, 'not_found')
      }
      if (this.receiptStatus === 'unavailable') {
        return failure(503, 'unavailable')
      }
      if (this.receiptStatus === 'failed') {
        return {
          status: 200,
          json: {
            operation_id,
            status: 'failed',
            error: failure(409, 'last_admin').json,
          },
        }
      }
      if (this.receiptStatus === 'processing') {
        return { status: 200, json: { operation_id, status: 'processing' } }
      }
      return {
        status: 200,
        json: {
          operation_id,
          status: 'completed',
          resource_id: 'member-one',
          audit_event_id: 'event-one',
          ...(this.receiptDelivery ? { delivery_status: this.receiptDelivery } : {}),
        },
      }
    }
    return undefined
  }

  private organizationReply(key: string, request: Request, path: string, url: URL): Reply {
    if (!this.signedIn) {
      return failure(401, 'unauthenticated')
    }
    if (this.selected !== 'org-first' || !this.modules.includes('organization-management')) {
      return failure(404, 'not_found')
    }
    const permission = path.endsWith('/invitations')
      ? 'organization.invitations.create'
      : path.endsWith('/audit-events')
        ? 'organization.audit.read'
        : path.endsWith('/roles') && path.includes('/members/')
          ? request.method() === 'PUT'
            ? 'organization.members.roles.write'
            : 'organization.members.roles.read'
          : path.endsWith('/roles')
            ? 'organization.roles.read'
            : 'organization.members.read'
    if (!this.permissions.includes(permission)) {
      return failure(403, 'permission_denied')
    }
    if (request.method() === 'GET' && this.readFailure?.path === path) {
      if (this.readFailure.status === 401) {
        this.signedIn = false
      }
      if (this.readFailure.status === 403) {
        this.permissions = []
      }
      return failure(this.readFailure.status, this.readFailure.code)
    }
    if (request.method() !== 'GET') {
      return this.write(request)
    }
    return this.organizationRead(key, path, url)
  }

  private organizationRead(key: string, path: string, url: URL): Reply {
    this.reads.push(`${path}${url.search}`)
    if (path === `${orgPath}/members`) {
      const items = this.largeLists
        ? [
            ...members,
            ...Array.from({ length: 19 }, (_, i) => ({
              id: `member-extra-${i}`,
              user_id: `user-extra-${i}`,
              name: `Extra member ${i}`,
              status: 'active',
            })),
          ]
        : members
      return { status: 200, json: paginate(items, url) }
    }
    if (path === `${orgPath}/roles`) {
      const items = this.largeLists
        ? [
            memberRole,
            adminRole,
            ...Array.from({ length: 19 }, (_, i) => ({
              ...memberRole,
              id: `role-extra-${i}`,
              name: `Extra role ${i}`,
              grantable: false,
              removable: false,
            })),
          ]
        : [memberRole, adminRole]
      return { status: 200, json: paginate(items, url) }
    }
    if (path === memberPath || path === `${orgPath}/members/member-two/roles`) {
      return {
        status: 200,
        json: this.roles(path === memberPath ? 'member-one' : 'member-two'),
        headers: { ETag: this.version },
      }
    }
    if (path === `${orgPath}/audit-events`) {
      const operation_id = this.writes.at(-1)?.key ?? 'operation-1234567890123'
      const event = {
        id: 'event-one',
        organization_id: 'org-first',
        actor_id: 'user-one',
        action: 'member.roles.replace',
        target_type: 'member',
        target_id: 'member-one',
        result: 'success',
        occurred_at: '2026-12-26T12:00:00Z',
        request_id: 'request-one',
        operation_id,
        role_change: { before: [memberRole.id], after: [memberRole.id, adminRole.id] },
      }
      const events = this.largeLists
        ? [
            event,
            ...Array.from({ length: 20 }, (_, i) => ({
              ...event,
              id: `event-${i + 2}`,
              operation_id: `operation-extra-${String(i).padStart(4, '0')}`,
            })),
          ]
        : [event]
      const filtered = events.filter(
        (item) =>
          (!url.searchParams.has('operation_id') ||
            item.operation_id === url.searchParams.get('operation_id')) &&
          (!url.searchParams.has('target_id') ||
            item.target_id === url.searchParams.get('target_id')),
      )
      return {
        status: 200,
        json: paginate(filtered, url),
      }
    }
    this.unexpected.push(key)
    return failure(404, 'not_found')
  }
}
