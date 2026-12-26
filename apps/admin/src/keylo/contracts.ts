import { z } from 'zod'

const text = z.string().min(1)
const organization = z.object({ id: text, name: text })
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
  permissions: z.array(z.string()),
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
