import { z } from 'zod'

import {
  localError,
  organizationPath,
  queryString,
  segment,
  strongEtag,
  writeHeaders,
} from './business-client-support'
import { type PageParams } from './contracts'
import {
  approvalWorkflowSchema,
  approvalWorkflowUpdateSchema,
  organizationApprovalCreateSchema,
  organizationApprovalDecisionSchema,
  organizationApprovalDetailSchema,
  organizationApprovalPageSchema,
  organizationApprovalSchema,
  organizationDictionaryImportPreviewRequestSchema,
  organizationDictionaryImportPreviewSchema,
  organizationFilePageSchema,
  organizationFileSchema,
  organizationFileUploadSchema,
  organizationJobCreateSchema,
  organizationJobPageSchema,
  organizationJobSchema,
  organizationResourceIdSchema,
  type ApprovalWorkflowUpdate,
  type OrganizationApprovalCreate,
  type OrganizationApprovalDecision,
  type OrganizationApprovalParams,
  type OrganizationDictionaryImportPreviewRequest,
  type OrganizationFileUpload,
  type OrganizationJobCreate,
} from './phase05-contracts'

function inputValue<T>(schema: z.ZodType<T>, value: T): T {
  const parsed = schema.safeParse(value)
  if (!parsed.success) {
    throw localError('invalid_input')
  }
  return parsed.data
}

function resourcePath(id: string) {
  return segment(inputValue(organizationResourceIdSchema, id))
}

function versionHeader(etag: string) {
  if (!/^"[0-9a-f]{64}"$/.test(etag)) {
    throw localError('invalid_etag')
  }
  return { 'If-Match': etag }
}

function match(condition: boolean) {
  if (!condition) {
    throw localError('invalid_response')
  }
}

function approvalQuery(params: OrganizationApprovalParams) {
  const { view, ...page } = params
  if (!z.enum(['requested', 'assigned']).optional().safeParse(view).success) {
    throw localError('invalid_input')
  }
  const query = queryString(page)
  return view ? query + (query ? '&' : '?') + 'view=' + view : query
}

/** 阶段 05 的文件、任务和审批请求共用会话传输与版本检查。 */
export abstract class Phase05Client {
  protected abstract request<T>(
    path: string,
    schema: z.ZodType<T>,
    method?: string,
    body?: unknown,
    timeout?: number,
    statuses?: readonly number[],
    options?: { headers?: Record<string, string>; signal?: AbortSignal },
  ): Promise<{ status: number; data: T; headers: Headers }>
  protected abstract download(
    path: string,
    signal?: AbortSignal,
  ): Promise<{ blob: Blob; filename: string }>

  private async phaseRead<T>(path: string, schema: z.ZodType<T>, signal?: AbortSignal) {
    return (await this.request(path, schema, 'GET', undefined, 45000, [200], { signal })).data
  }

  private async phaseVersioned<T>(path: string, schema: z.ZodType<T>, signal?: AbortSignal) {
    const { data, headers } = await this.request(path, schema, 'GET', undefined, 45000, [200], {
      signal,
    })
    return { data, etag: strongEtag(headers) }
  }

  private async phaseWrite<T>(
    path: string,
    schema: z.ZodType<T>,
    method: 'POST' | 'PUT',
    body: unknown,
    operationId: string,
    proof?: string,
    etag?: string,
    status = 200,
  ) {
    return this.request(path, schema, method, body, 45000, [status], {
      headers: writeHeaders(operationId, proof, etag),
    })
  }

  private async phaseVersionedWrite<T>(
    path: string,
    schema: z.ZodType<T>,
    method: 'POST' | 'PUT',
    body: unknown,
    etag: string,
    operationId: string,
    proof?: string,
    status = 200,
  ) {
    versionHeader(etag)
    const { data, headers } = await this.phaseWrite(
      path,
      schema,
      method,
      body,
      operationId,
      proof,
      etag,
      status,
    )
    return { data, etag: strongEtag(headers) }
  }

  async listOrganizationFiles(org: string, params: PageParams, signal?: AbortSignal) {
    return this.phaseRead(
      organizationPath(org) + '/files' + queryString(params),
      organizationFilePageSchema,
      signal,
    )
  }

  async getOrganizationFile(org: string, id: string, signal?: AbortSignal) {
    const data = await this.phaseRead(
      organizationPath(org) + '/files/' + resourcePath(id),
      organizationFileSchema,
      signal,
    )
    match(data.id === id)
    return data
  }

  async downloadOrganizationFile(org: string, id: string, signal?: AbortSignal) {
    return this.download(organizationPath(org) + '/files/' + resourcePath(id) + '/content', signal)
  }

  async createOrganizationFile(
    org: string,
    input: OrganizationFileUpload,
    operationId: string,
    proof?: string,
  ) {
    const body = inputValue(organizationFileUploadSchema, input)
    const { data } = await this.phaseWrite(
      organizationPath(org) + '/files',
      organizationFileSchema,
      'POST',
      body,
      operationId,
      proof,
      undefined,
      201,
    )
    match(data.name === body.name && data.media_type === body.media_type)
    return data
  }

  async listOrganizationJobs(org: string, params: PageParams, signal?: AbortSignal) {
    return this.phaseRead(
      organizationPath(org) + '/jobs' + queryString(params),
      organizationJobPageSchema,
      signal,
    )
  }

  async getOrganizationJob(org: string, id: string, signal?: AbortSignal) {
    const data = await this.phaseRead(
      organizationPath(org) + '/jobs/' + resourcePath(id),
      organizationJobSchema,
      signal,
    )
    match(data.id === id)
    return data
  }

  async downloadOrganizationJobResult(org: string, id: string, signal?: AbortSignal) {
    const result = await this.download(
      organizationPath(org) + '/jobs/' + resourcePath(id) + '/result',
      signal,
    )
    match(/^dictionary-[a-z][a-z0-9_]{0,47}\.csv$/.test(result.filename))
    return result
  }

  async previewOrganizationDictionaryImport(
    org: string,
    input: OrganizationDictionaryImportPreviewRequest,
    etag: string,
    signal?: AbortSignal,
  ) {
    const body = inputValue(organizationDictionaryImportPreviewRequestSchema, input)
    const { data } = await this.request(
      organizationPath(org) + '/jobs/import-preview',
      organizationDictionaryImportPreviewSchema,
      'POST',
      body,
      45000,
      [200],
      { headers: versionHeader(etag), signal },
    )
    match(data.file_id === body.file_id && data.dictionary_code === body.dictionary_code)
    return data
  }

  async createOrganizationJob(
    org: string,
    input: OrganizationJobCreate,
    etag: string,
    operationId: string,
    proof?: string,
  ) {
    const body = inputValue(organizationJobCreateSchema, input)
    versionHeader(etag)
    const { data } = await this.phaseWrite(
      organizationPath(org) + '/jobs',
      organizationJobSchema,
      'POST',
      body,
      operationId,
      proof,
      etag,
      202,
    )
    match(
      data.kind === body.kind &&
        data.dictionary_code === body.dictionary_code &&
        (body.kind !== 'dictionary_csv_import' || data.file_id === body.file_id),
    )
    return data
  }

  async cancelOrganizationJob(org: string, id: string, operationId: string) {
    const { data } = await this.phaseWrite(
      organizationPath(org) + '/jobs/' + resourcePath(id) + '/cancellation',
      organizationJobSchema,
      'POST',
      {},
      operationId,
    )
    match(data.id === id)
    return data
  }

  async getAnnouncementApprovalWorkflow(org: string, signal?: AbortSignal) {
    return this.phaseVersioned(
      organizationPath(org) + '/approval-workflows/announcement-publication',
      approvalWorkflowSchema,
      signal,
    )
  }

  async replaceAnnouncementApprovalDraft(
    org: string,
    input: ApprovalWorkflowUpdate,
    etag: string,
    operationId: string,
    proof?: string,
  ) {
    const body = inputValue(approvalWorkflowUpdateSchema, input)
    return this.phaseVersionedWrite(
      organizationPath(org) + '/approval-workflows/announcement-publication/draft',
      approvalWorkflowSchema,
      'PUT',
      body,
      etag,
      operationId,
      proof,
    )
  }

  async publishAnnouncementApprovalWorkflow(
    org: string,
    etag: string,
    operationId: string,
    proof?: string,
  ) {
    return this.phaseVersionedWrite(
      organizationPath(org) + '/approval-workflows/announcement-publication/publication',
      approvalWorkflowSchema,
      'POST',
      {},
      etag,
      operationId,
      proof,
    )
  }

  async deactivateAnnouncementApprovalWorkflow(
    org: string,
    etag: string,
    operationId: string,
    proof?: string,
  ) {
    return this.phaseVersionedWrite(
      organizationPath(org) + '/approval-workflows/announcement-publication/deactivation',
      approvalWorkflowSchema,
      'POST',
      {},
      etag,
      operationId,
      proof,
    )
  }

  async listOrganizationApprovals(
    org: string,
    params: OrganizationApprovalParams,
    signal?: AbortSignal,
  ) {
    return this.phaseRead(
      organizationPath(org) + '/approvals' + approvalQuery(params),
      organizationApprovalPageSchema,
      signal,
    )
  }

  async getOrganizationApproval(org: string, id: string, signal?: AbortSignal) {
    const result = await this.phaseVersioned(
      organizationPath(org) + '/approvals/' + resourcePath(id),
      organizationApprovalDetailSchema,
      signal,
    )
    match(
      result.data.id === id &&
        result.data.announcement.id === result.data.announcement_id &&
        result.data.announcement.scope === 'organization',
    )
    return result
  }

  async submitOrganizationApproval(
    org: string,
    input: OrganizationApprovalCreate,
    etag: string,
    operationId: string,
    proof?: string,
  ) {
    const body = inputValue(organizationApprovalCreateSchema, input)
    const result = await this.phaseVersionedWrite(
      organizationPath(org) + '/approvals',
      organizationApprovalSchema,
      'POST',
      body,
      etag,
      operationId,
      proof,
      201,
    )
    match(result.data.announcement_id === body.announcement_id)
    return result
  }

  async decideOrganizationApproval(
    org: string,
    id: string,
    input: OrganizationApprovalDecision,
    etag: string,
    operationId: string,
    proof?: string,
  ) {
    const body = inputValue(organizationApprovalDecisionSchema, input)
    const result = await this.phaseVersionedWrite(
      organizationPath(org) + '/approvals/' + resourcePath(id) + '/decision',
      organizationApprovalSchema,
      'POST',
      body,
      etag,
      operationId,
      proof,
    )
    match(result.data.id === id)
    return result
  }

  async withdrawOrganizationApproval(org: string, id: string, etag: string, operationId: string) {
    const result = await this.phaseVersionedWrite(
      organizationPath(org) + '/approvals/' + resourcePath(id) + '/withdrawal',
      organizationApprovalSchema,
      'POST',
      {},
      etag,
      operationId,
    )
    match(result.data.id === id)
    return result
  }

  async executeOrganizationApproval(
    org: string,
    id: string,
    etag: string,
    operationId: string,
    proof?: string,
  ) {
    const result = await this.phaseVersionedWrite(
      organizationPath(org) + '/approvals/' + resourcePath(id) + '/execution',
      organizationApprovalSchema,
      'POST',
      {},
      etag,
      operationId,
      proof,
    )
    match(result.data.id === id)
    return result
  }
}
