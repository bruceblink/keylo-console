import { z } from 'zod'

import { announcementSchema, dictionaryCodeSchema } from './business-contracts'
import { paginationSchema, type PageParams } from './contracts'

const text = z.string().min(1)
const uuid = z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/)
export const organizationResourceIdSchema = uuid
const timestamp = z.iso
  .datetime({ offset: true })
  .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|\+00:00)$/)
const positive = z.number().int().min(1)
const count = z.number().int().min(0).max(100)
const fileName = z
  .string()
  .refine(
    (name) =>
      new TextEncoder().encode(name).length <= 255 &&
      name.trim() === name &&
      !/[\p{Cc}/\\]/u.test(name) &&
      /^.+\.(txt|csv)$/i.test(name),
  )
export const organizationFileNameSchema = fileName
const mediaType = z.enum(['text/plain', 'text/csv'])
function matchingName(name: string, media: z.infer<typeof mediaType>) {
  return name.toLowerCase().endsWith(media === 'text/plain' ? '.txt' : '.csv')
}
function validContent(value: string) {
  if (
    value.length < 4 ||
    value.length > 1398104 ||
    !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value)
  ) {
    return false
  }
  try {
    const binary = atob(value)
    if (!binary.length || binary.length > 1048576 || btoa(binary) !== value) {
      return false
    }
    const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0))
    const content = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
    return !/\p{Cc}/u.test(content.replace(/[\t\r\n]/g, ''))
  } catch {
    return false
  }
}
export const organizationFileUploadSchema = z
  .strictObject({
    name: fileName,
    media_type: mediaType,
    content_base64: z.string().refine(validContent),
  })
  .refine((value) => matchingName(value.name, value.media_type))
export const organizationFileSchema = z
  .strictObject({
    id: uuid,
    name: fileName,
    media_type: mediaType,
    size_bytes: positive.max(1048576),
    status: z.literal('ready'),
    created_at: timestamp,
  })
  .refine((value) => matchingName(value.name, value.media_type))
export const organizationFilePageSchema = z.strictObject({
  items: z.array(organizationFileSchema),
  pagination: paginationSchema,
})
export const organizationJobCreateSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('dictionary_csv_export'),
    dictionary_code: dictionaryCodeSchema,
  }),
  z.strictObject({
    kind: z.literal('dictionary_csv_import'),
    dictionary_code: dictionaryCodeSchema,
    file_id: uuid,
    confirmed: z.literal(true),
  }),
])
export const organizationJobSchema = z
  .strictObject({
    id: uuid,
    kind: z.enum(['dictionary_csv_export', 'dictionary_csv_import']),
    dictionary_code: dictionaryCodeSchema,
    status: z.enum(['queued', 'running', 'succeeded', 'failed', 'cancelled']),
    attempt_count: z.number().int().min(0).max(3),
    created_at: timestamp,
    updated_at: timestamp,
    error_code: z
      .enum(['source_changed', 'permission_denied', 'attempts_exhausted', 'invalid_import_file'])
      .optional(),
    file_id: uuid.optional(),
    applied_version: positive.optional(),
  })
  .refine(
    (job) =>
      (job.status === 'failed') === (job.error_code !== undefined) &&
      (job.kind === 'dictionary_csv_import'
        ? job.file_id !== undefined &&
          (job.status === 'succeeded') === (job.applied_version !== undefined)
        : job.file_id === undefined && job.applied_version === undefined),
  )
export const organizationJobPageSchema = z.strictObject({
  items: z.array(organizationJobSchema),
  pagination: paginationSchema,
})
export const organizationDictionaryImportPreviewRequestSchema = z.strictObject({
  file_id: uuid,
  dictionary_code: dictionaryCodeSchema,
})
const summary = z.strictObject({
  name: text,
  enabled: z.boolean(),
  is_public: z.boolean(),
  item_count: count,
})
export const organizationDictionaryImportPreviewSchema = z.strictObject({
  file_id: uuid,
  dictionary_code: dictionaryCodeSchema,
  current: summary,
  incoming: summary,
  added_items: count,
  removed_items: count,
  changed_items: count,
  order_changed: z.boolean(),
})

export const approvalWorkflowUpdateSchema = z.strictObject({ reviewer_member_id: text })
export const approvalWorkflowSchema = z.strictObject({
  revision: z.number().int().min(0),
  draft: approvalWorkflowUpdateSchema.optional(),
  active: approvalWorkflowUpdateSchema.extend({ version: positive }).optional(),
})
export const organizationApprovalCreateSchema = z.strictObject({
  kind: z.literal('announcement_publish'),
  announcement_id: text,
})
const approvalComment = z
  .string()
  .refine(
    (value) =>
      value.trim() === value &&
      Array.from(value).length >= 1 &&
      Array.from(value).length <= 500 &&
      !/\p{Cc}/u.test(value),
  )
export const organizationApprovalDecisionSchema = z
  .strictObject({
    decision: z.enum(['approve', 'reject']),
    comment: approvalComment.optional(),
  })
  .refine((value) => value.decision !== 'reject' || value.comment !== undefined)
export const organizationApprovalSchema = z.strictObject({
  id: uuid,
  kind: z.literal('announcement_publish'),
  announcement_id: text,
  workflow_version: positive,
  requester_id: text,
  reviewer_member_id: text,
  status: z.enum(['pending', 'approved', 'rejected', 'withdrawn', 'expired']),
  execution_status: z.enum(['not_started', 'succeeded', 'failed']),
  revision: positive,
  created_at: timestamp,
  expires_at: timestamp,
  decided_at: timestamp.optional(),
  failure_code: z.enum(['source_changed', 'announcement_expired', 'approval_expired']).optional(),
})
export const organizationApprovalDetailSchema = organizationApprovalSchema.extend({
  decision_comment: approvalComment.optional(),
  announcement: announcementSchema,
})
export const organizationApprovalPageSchema = z.strictObject({
  items: z.array(organizationApprovalSchema),
  pagination: paginationSchema,
})
export type ApprovalWorkflowUpdate = z.infer<typeof approvalWorkflowUpdateSchema>
export type OrganizationApprovalDetail = z.infer<typeof organizationApprovalDetailSchema>
export type OrganizationApprovalCreate = z.infer<typeof organizationApprovalCreateSchema>
export type OrganizationApprovalDecision = z.infer<typeof organizationApprovalDecisionSchema>
export type OrganizationApprovalParams = PageParams & { view?: 'requested' | 'assigned' }
export type OrganizationFileUpload = z.infer<typeof organizationFileUploadSchema>
export type OrganizationJobCreate = z.infer<typeof organizationJobCreateSchema>
export type OrganizationDictionaryImportPreviewRequest = z.infer<
  typeof organizationDictionaryImportPreviewRequestSchema
>
