import { z } from 'zod'

const text = z.string().min(1)
const organization = z.object({ id: text, name: text })
const platformPermissionSchema = z.enum([
  'platform.announcements.publish',
  'platform.announcements.read',
  'platform.announcements.write',
  'platform.audit.read',
  'platform.dictionaries.read',
  'platform.dictionaries.write',
  'platform.parameters.read',
  'platform.parameters.write',
])
export type PlatformPermission = z.infer<typeof platformPermissionSchema>
const organizationPermissionSchema = z.enum([
  'organization.announcements.publish',
  'organization.announcements.read',
  'organization.announcements.write',
  'organization.approvals.manage',
  'organization.approvals.review',
  'organization.audit.read',
  'organization.dictionaries.export',
  'organization.dictionaries.import',
  'organization.dictionaries.read',
  'organization.dictionaries.write',
  'organization.files.download',
  'organization.files.read',
  'organization.files.write',
  'organization.invitations.create',
  'organization.members.read',
  'organization.members.roles.read',
  'organization.members.roles.write',
  'organization.parameters.read',
  'organization.parameters.write',
  'organization.roles.read',
])
export const bootstrapSchema = z.strictObject({
  installation: z.enum(['ready', 'setup_required', 'unavailable']),
  mode: z.enum(['standalone-admin', 'standalone-iam', 'saas-platform', 'standalone-pki']),
  site_name: text,
  modules: z.array(z.string()),
  login_methods: z.array(z.literal('password')),
  api_version: z.literal('1'),
  csrf_token: text,
})
export const sessionSchema = z.object({
  user: organization,
  organizations: z.array(organization),
  active_organization_id: text.optional(),
  permissions: z.array(organizationPermissionSchema),
  platform_permissions: z.array(platformPermissionSchema),
  csrf_token: text,
})
export const selectedSessionSchema = sessionSchema.required({ active_organization_id: true })
export const pendingSchema = z.object({ verification_id: text, method: z.literal('totp') })
export const installationResultSchema = z.strictObject({
  organization_id: text,
  administrator_id: text,
})
export const proofSchema = z.object({ proof: text, expires_in: z.literal(300) })
export const errorSchema = z.object({
  code: text,
  message: z.string(),
  request_id: z.string(),
  verification_id: text.optional(),
  issues: z
    .array(z.object({ path: z.array(z.string()), code: text, message: z.string() }))
    .optional(),
})
export type Bootstrap = z.infer<typeof bootstrapSchema>
export type Session = z.infer<typeof sessionSchema>
export type PendingVerification = z.infer<typeof pendingSchema>
export type ApiFailure = z.infer<typeof errorSchema>
export type LoginRequest = { username: string; password: string }
export type InstallationRequest = {
  installation_credential: string
  organization_name: string
  administrator: LoginRequest
}

const uniqueIds = z.array(text).refine((ids) => new Set(ids).size === ids.length)
const timestamp = z.iso.datetime({ offset: true })
export const operationIdSchema = z.string().regex(/^[A-Za-z0-9_-]{16,64}$/)
export const paginationSchema = z.strictObject({
  page: z.number().int().min(1),
  page_size: z.number().int().min(1).max(100),
  total: z.number().int().min(0),
  total_pages: z.number().int().min(0),
})
const memberSchema = z.strictObject({
  id: text,
  user_id: text,
  name: text,
  status: z.enum(['active', 'disabled']),
})
const roleSchema = z.strictObject({
  id: text,
  name: text,
  permissions: z
    .array(organizationPermissionSchema)
    .refine((items) => new Set(items).size === items.length),
  grantable: z.boolean(),
  removable: z.boolean(),
  restriction_reason: text.optional(),
})
export const memberPageSchema = z.strictObject({
  items: z.array(memberSchema),
  pagination: paginationSchema,
})
export const rolePageSchema = z.strictObject({
  items: z.array(roleSchema),
  pagination: paginationSchema,
})
export const memberRolesSchema = z.strictObject({
  member_id: z.string(),
  role_ids: uniqueIds,
  has_protected_roles: z.boolean(),
  protected_roles: z.array(roleSchema),
})
export const invitationRecipientSchema = z
  .string()
  .max(254)
  .regex(z.regexes.html5Email)
  .refine((value) => {
    const separator = value.lastIndexOf('@')
    const local = value.slice(0, separator)
    return (
      separator > 0 &&
      separator <= 64 &&
      !local.startsWith('.') &&
      !local.endsWith('.') &&
      !local.includes('..') &&
      value.slice(separator + 1).includes('.')
    )
  })
export const invitationSchema = z.strictObject({
  id: text,
  recipient: invitationRecipientSchema,
  expires_at: timestamp,
  delivery_status: z.enum(['sent', 'failed']),
})
export const acceptedInvitationSchema = z.strictObject({
  organization_id: text,
  member_id: text,
  user_id: text,
})
const auditEventSchema = z.strictObject({
  id: z.string(),
  organization_id: z.string(),
  actor_id: z.string(),
  action: z.string(),
  target_type: z.string(),
  target_id: z.string(),
  result: z.enum(['success', 'denied', 'failed']),
  occurred_at: timestamp,
  request_id: z.string(),
  operation_id: operationIdSchema,
  role_change: z.strictObject({ before: uniqueIds, after: uniqueIds }).optional(),
})
export const auditPageSchema = z.strictObject({
  items: z.array(auditEventSchema),
  pagination: paginationSchema,
})
export const operationSchema = z.discriminatedUnion('status', [
  z.strictObject({ operation_id: operationIdSchema, status: z.literal('processing') }),
  z.strictObject({
    operation_id: operationIdSchema,
    status: z.literal('completed'),
    resource_id: text,
    audit_event_id: text,
    delivery_status: z.enum(['sent', 'failed']).optional(),
  }),
  z.strictObject({
    operation_id: operationIdSchema,
    status: z.literal('failed'),
    error: errorSchema,
  }),
])

export type OrganizationPermission = z.infer<typeof organizationPermissionSchema>
export type Member = z.infer<typeof memberSchema>
export type Role = z.infer<typeof roleSchema>
export type MemberPage = z.infer<typeof memberPageSchema>
export type MemberRoles = z.infer<typeof memberRolesSchema>
export type Invitation = z.infer<typeof invitationSchema>
export type InvitationRequest = { recipient: string }
export type AcceptInvitationRequest = {
  invitation_credential: string
  username: string
  password: string
}
export type ReplaceRolesRequest = { role_ids: string[] }
export type AuditEvent = z.infer<typeof auditEventSchema>
export type OperationReceipt = z.infer<typeof operationSchema>
export type OperationCompleted = Extract<OperationReceipt, { status: 'completed' }>
export type OperationFailed = Extract<OperationReceipt, { status: 'failed' }>
export type PageParams = { page?: number; page_size?: number }
export type AuditParams = PageParams & {
  operation_id?: string
  request_id?: string
  actor_id?: string
  target_id?: string
  from?: string
  to?: string
}

const pageParamsSchema = z.strictObject({
  page: z.number().int().min(1).max(1_000_000).optional(),
  page_size: z.number().int().min(1).max(100).optional(),
})
const utcQueryTime = z.iso.datetime({ offset: true }).regex(/(?:Z|\+00:00)$/)
export const auditParamsSchema = pageParamsSchema.extend({
  operation_id: operationIdSchema.optional(),
  request_id: text.optional(),
  actor_id: text.optional(),
  target_id: text.optional(),
  from: utcQueryTime.optional(),
  to: utcQueryTime.optional(),
})
