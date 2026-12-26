import { describe, expect, it } from 'vitest'

import { type KeyloClient } from './client'
import { dereference, example, located, request, scenario, specification } from './openapi-pairing'

const org = 'org-1'
const code = 'ticket_type'
const key = 'workbench.announcement_limit'
const id = 'announcement-1'
const etag = `"${'a'.repeat(64)}"`
const nextEtag = `"${'b'.repeat(64)}"`
const operationId = '0195b4e2-0000-7000-8000-000000000001'
const proof = 'test-proof'
const page = { page: 2, page_size: 37 }

const calls: Record<string, (client: KeyloClient) => Promise<unknown>> = {
  listOrganizationDictionaries: (c) => c.listOrganizationDictionaries(org, page),
  createOrganizationDictionary: (c) =>
    c.createOrganizationDictionary(
      org,
      request('createOrganizationDictionary'),
      operationId,
      proof,
    ),
  getOrganizationDictionary: (c) => c.getOrganizationDictionary(org, code),
  replaceOrganizationDictionary: (c) =>
    c.replaceOrganizationDictionary(
      org,
      code,
      request('replaceOrganizationDictionary'),
      etag,
      operationId,
      proof,
    ),
  getPublicDictionary: (c) => c.getPublicDictionary(code),
  getPublishedOrganizationDictionary: (c) => c.getPublishedOrganizationDictionary(org, code),
  getWorkbench: (c) => c.getWorkbench(),
  getOrganizationWorkbench: (c) => c.getOrganizationWorkbench(org),
  listPlatformAnnouncements: (c) => c.listPlatformAnnouncements(page),
  createPlatformAnnouncement: (c) =>
    c.createPlatformAnnouncement(request('createPlatformAnnouncement'), operationId, proof),
  getPlatformAnnouncement: (c) => c.getPlatformAnnouncement(id),
  replacePlatformAnnouncement: (c) =>
    c.replacePlatformAnnouncement(
      id,
      request('replacePlatformAnnouncement'),
      etag,
      operationId,
      proof,
    ),
  setPlatformAnnouncementStatus: (c) =>
    c.setPlatformAnnouncementStatus(
      id,
      request('setPlatformAnnouncementStatus'),
      etag,
      operationId,
      proof,
    ),
  listOrganizationAnnouncements: (c) => c.listOrganizationAnnouncements(org, page),
  createOrganizationAnnouncement: (c) =>
    c.createOrganizationAnnouncement(
      org,
      request('createOrganizationAnnouncement'),
      operationId,
      proof,
    ),
  getOrganizationAnnouncement: (c) => c.getOrganizationAnnouncement(org, id),
  replaceOrganizationAnnouncement: (c) =>
    c.replaceOrganizationAnnouncement(
      org,
      id,
      request('replaceOrganizationAnnouncement'),
      etag,
      operationId,
      proof,
    ),
  setOrganizationAnnouncementStatus: (c) =>
    c.setOrganizationAnnouncementStatus(
      org,
      id,
      request('setOrganizationAnnouncementStatus'),
      etag,
      operationId,
      proof,
    ),
  listPublishedAnnouncements: (c) => c.listPublishedAnnouncements(page),
  listPublishedOrganizationAnnouncements: (c) =>
    c.listPublishedOrganizationAnnouncements(org, page),
  listPlatformParameters: (c) => c.listPlatformParameters(page),
  getPlatformParameter: (c) => c.getPlatformParameter(key),
  replacePlatformParameter: (c) =>
    c.replacePlatformParameter(key, request('replacePlatformParameter'), etag, operationId, proof),
  listOrganizationParameters: (c) => c.listOrganizationParameters(org, page),
  getOrganizationParameter: (c) => c.getOrganizationParameter(org, key),
  replaceOrganizationParameter: (c) =>
    c.replaceOrganizationParameter(
      org,
      key,
      request('replaceOrganizationParameter'),
      etag,
      operationId,
      proof,
    ),
  listPlatformAuditEvents: (c) => c.listPlatformAuditEvents(page),
  listPlatformDictionaries: (c) => c.listPlatformDictionaries(page),
  createPlatformDictionary: (c) =>
    c.createPlatformDictionary(request('createPlatformDictionary'), operationId, proof),
  getPlatformDictionary: (c) => c.getPlatformDictionary(code),
  replacePlatformDictionary: (c) =>
    c.replacePlatformDictionary(
      code,
      request('replacePlatformDictionary'),
      etag,
      operationId,
      proof,
    ),
}

describe.skipIf(!specification)('业务接口配对规格', () => {
  it.each(Object.entries(calls))('%s 按规格发送并解析响应', async (name, invoke) => {
    const { path, method, operation } = located(name)
    const status = Number(Object.keys(operation.responses).find((code) => code.startsWith('2')))
    const response = dereference(operation.responses[String(status)]!)
    const hasEtag = Boolean(response.headers?.ETag)
    const pathValues: Record<string, string> = {
      organization_id: org,
      code,
      key,
      announcement_id: id,
    }
    const pathParams = Object.fromEntries(
      [...path.matchAll(/\{([^}]+)\}/g)].map((match) => [match[1]!, pathValues[match[1]!]!]),
    )
    const query =
      path.endsWith('s') && method === 'get' && operation.parameters?.length
        ? { page: '2', page_size: '37' }
        : undefined
    const headers =
      method !== 'get'
        ? {
            'Idempotency-Key': operationId,
            'X-Step-Up-Proof': proof,
            ...(method === 'put' ? { 'If-Match': etag } : {}),
          }
        : undefined
    const { client, verifyCalls } = scenario([
      { id: 'getBootstrap', status: 200 },
      {
        id: name,
        status,
        pathParams,
        query,
        headers,
        responseHeaders: hasEtag ? { ETag: nextEtag } : undefined,
      },
    ])
    await client.bootstrap()
    const data = example(response)
    await expect(invoke(client)).resolves.toEqual(hasEtag ? { data, etag: nextEtag } : data)
    verifyCalls()
  })
})
