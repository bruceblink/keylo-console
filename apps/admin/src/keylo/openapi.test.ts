import { describe, expect, it } from 'vitest'

import {
  dereference,
  example,
  located,
  operations,
  request,
  scenario,
  spec,
  specification,
} from './openapi-pairing'

describe.skipIf(!specification)('配对 Keylo 会话 OpenAPI', () => {
  it('列出并定位全部已实现操作', () => {
    expect(spec().openapi).toMatch(/^3\./)
    expect(spec().info.version).toBe('1.5.0')
    const expected = [
      'getBootstrap',
      'install',
      'getSession',
      'login',
      'logout',
      'verifyLogin',
      'verifyStepUp',
      'selectOrganization',
      'inviteMember',
      'acceptInvitation',
      'listOrganizationMembers',
      'listOrganizationRoles',
      'getMemberRoles',
      'replaceMemberRoles',
      'listOrganizationAuditEvents',
      'getOperation',
      'listOrganizationDictionaries',
      'createOrganizationDictionary',
      'getOrganizationDictionary',
      'replaceOrganizationDictionary',
      'getPublicDictionary',
      'getPublishedOrganizationDictionary',
      'getWorkbench',
      'getOrganizationWorkbench',
      'listPlatformAnnouncements',
      'createPlatformAnnouncement',
      'getPlatformAnnouncement',
      'replacePlatformAnnouncement',
      'setPlatformAnnouncementStatus',
      'listOrganizationAnnouncements',
      'createOrganizationAnnouncement',
      'getOrganizationAnnouncement',
      'replaceOrganizationAnnouncement',
      'setOrganizationAnnouncementStatus',
      'listPublishedAnnouncements',
      'listPublishedOrganizationAnnouncements',
      'listPlatformParameters',
      'getPlatformParameter',
      'replacePlatformParameter',
      'listOrganizationParameters',
      'getOrganizationParameter',
      'replaceOrganizationParameter',
      'listPlatformAuditEvents',
      'listPlatformDictionaries',
      'createPlatformDictionary',
      'getPlatformDictionary',
      'replacePlatformDictionary',
      'getAnnouncementApprovalWorkflow',
      'replaceAnnouncementApprovalDraft',
      'publishAnnouncementApprovalWorkflow',
      'deactivateAnnouncementApprovalWorkflow',
      'listOrganizationApprovals',
      'submitOrganizationApproval',
      'getOrganizationApproval',
      'decideOrganizationApproval',
      'withdrawOrganizationApproval',
      'executeOrganizationApproval',
      'listOrganizationFiles',
      'createOrganizationFile',
      'getOrganizationFile',
      'downloadOrganizationFile',
      'listOrganizationJobs',
      'createOrganizationJob',
      'previewOrganizationDictionaryImport',
      'getOrganizationJob',
      'cancelOrganizationJob',
      'downloadOrganizationJobResult',
    ]
    expect(spec()['x-implemented-operations']).toHaveLength(expected.length)
    expect(new Set(spec()['x-implemented-operations'])).toEqual(new Set(expected))
    expect(new Set(operations().keys())).toEqual(new Set(expected))
  })
})

describe.skipIf(!specification)('配对 Keylo 会话流程', () => {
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

describe.skipIf(!specification)('组织接口约定', () => {
  it('核对组织操作的权限、来源、请求头和响应版本约定', () => {
    const permissions = {
      inviteMember: 'organization.invitations.create',
      listOrganizationMembers: 'organization.members.read',
      listOrganizationRoles: 'organization.roles.read',
      getMemberRoles: 'organization.members.roles.read',
      replaceMemberRoles: 'organization.members.roles.write',
      listOrganizationAuditEvents: 'organization.audit.read',
    }
    for (const [id, permission] of Object.entries(permissions)) {
      const { operation } = located(id)
      expect(operation['x-access-scope']).toBe('organization')
      expect(operation['x-required-permission']).toBe(permission)
      expect(operation.security?.some((entry) => 'sessionCookie' in entry)).toBe(true)
    }
    expect(located('acceptInvitation').operation['x-access-scope']).toBe('preauth')
    expect(located('getOperation').operation['x-access-scope']).toBe('operation')
    for (const id of ['getMemberRoles', 'replaceMemberRoles']) {
      const response = dereference(located(id).operation.responses['200']!)
      expect(response.headers?.ETag).toMatchObject({
        required: true,
        schema: { type: 'string', pattern: '^"[0-9a-f]{64}"$' },
      })
    }
    for (const id of ['inviteMember', 'replaceMemberRoles']) {
      const { operation } = located(id)
      const parameters = operation.parameters?.map(dereference) ?? []
      expect(parameters.find((p) => p.name === 'Idempotency-Key')).toMatchObject({
        in: 'header',
        required: true,
      })
      expect(parameters.find((p) => p.name === 'X-Step-Up-Proof')).toMatchObject({
        in: 'header',
        required: false,
      })
    }
    expect(
      located('replaceMemberRoles')
        .operation.parameters?.map(dereference)
        .find((p) => p.name === 'If-Match'),
    ).toMatchObject({ in: 'header', required: true })
  })
})

describe.skipIf(!specification)('组织接口配对流程', () => {
  it('按配对规范读取组织数据、邀请、变更角色并查询回执', async () => {
    const org = 'org-1'
    const member = 'principal-1'
    const operation = example(located('getOperation').operation.responses['200']!) as {
      operation_id: string
    }
    const operationId = operation.operation_id
    const invitationOperationId = '0195b4e2-0000-7000-8000-000000000002'
    const proof = example(located('verifyStepUp').operation.responses['200']!) as { proof: string }
    const invitationProof = `${proof.proof}-invitation`
    const etag = `"${'a'.repeat(64)}"`
    const nextEtag = `"${'b'.repeat(64)}"`
    const page = { page: 2, page_size: 37 }
    const pageQuery = { page: '2', page_size: '37' }
    const audit = {
      ...page,
      operation_id: operationId,
      request_id: 'req-1',
      actor_id: 'user-1',
      target_id: member,
      from: '2026-12-26T00:00:00Z',
      to: '2026-12-27T00:00:00Z',
    }
    const { client, verifyCalls } = scenario([
      { id: 'getBootstrap', status: 200 },
      {
        id: 'listOrganizationMembers',
        status: 200,
        pathParams: { organization_id: org },
        query: pageQuery,
      },
      {
        id: 'listOrganizationRoles',
        status: 200,
        pathParams: { organization_id: org },
        query: pageQuery,
      },
      {
        id: 'getMemberRoles',
        status: 200,
        pathParams: { organization_id: org, member_id: member },
        responseHeaders: { ETag: etag },
      },
      {
        id: 'replaceMemberRoles',
        status: 200,
        pathParams: { organization_id: org, member_id: member },
        headers: {
          'If-Match': etag,
          'Idempotency-Key': operationId,
          'X-Step-Up-Proof': proof.proof,
        },
        responseHeaders: { ETag: nextEtag },
      },
      {
        id: 'inviteMember',
        status: 201,
        pathParams: { organization_id: org },
        headers: { 'Idempotency-Key': invitationOperationId, 'X-Step-Up-Proof': invitationProof },
      },
      { id: 'acceptInvitation', status: 201 },
      { id: 'getOperation', status: 200, pathParams: { operation_id: operationId } },
      {
        id: 'listOrganizationAuditEvents',
        status: 200,
        pathParams: { organization_id: org },
        query: { ...audit, page: '2', page_size: '37' },
      },
    ])
    await client.bootstrap()
    await expect(client.listOrganizationMembers(org, page)).resolves.toEqual(
      example(located('listOrganizationMembers').operation.responses['200']!),
    )
    await expect(client.listOrganizationRoles(org, page)).resolves.toEqual(
      example(located('listOrganizationRoles').operation.responses['200']!),
    )
    const roles = example(located('getMemberRoles').operation.responses['200']!)
    await expect(client.getMemberRoles(org, member)).resolves.toEqual({ data: roles, etag })
    await expect(
      client.replaceMemberRoles(
        org,
        member,
        request('replaceMemberRoles'),
        etag,
        operationId,
        proof.proof,
      ),
    ).resolves.toEqual({
      data: example(located('replaceMemberRoles').operation.responses['200']!),
      etag: nextEtag,
    })
    await expect(
      client.inviteMember(org, request('inviteMember'), invitationOperationId, invitationProof),
    ).resolves.toEqual(example(located('inviteMember').operation.responses['201']!))
    await expect(client.acceptInvitation(request('acceptInvitation'))).resolves.toEqual(
      example(located('acceptInvitation').operation.responses['201']!),
    )
    await expect(client.getOperation(operationId)).resolves.toEqual(operation)
    await expect(client.listOrganizationAuditEvents(org, audit)).resolves.toEqual(
      example(located('listOrganizationAuditEvents').operation.responses['200']!),
    )
    verifyCalls()
  })
})

describe.skipIf(!specification)('组织接口错误处理', () => {
  it('保留规格中的二次验证、版本冲突和邀请错误回执', async () => {
    const org = 'org-1'
    const member = 'principal-1'
    const operationId = '0195b4e2-0000-7000-8000-000000000001'
    const etag = `"${'a'.repeat(64)}"`
    const { client, verifyCalls } = scenario([
      { id: 'getBootstrap', status: 200 },
      {
        id: 'inviteMember',
        status: 428,
        pathParams: { organization_id: org },
        headers: { 'Idempotency-Key': operationId },
      },
      {
        id: 'replaceMemberRoles',
        status: 412,
        pathParams: { organization_id: org, member_id: member },
        headers: { 'If-Match': etag, 'Idempotency-Key': operationId },
      },
      { id: 'acceptInvitation', status: 403 },
      {
        id: 'replaceMemberRoles',
        status: 409,
        exampleName: 'lastAdmin',
        pathParams: { organization_id: org, member_id: member },
        headers: { 'If-Match': etag, 'Idempotency-Key': operationId },
      },
    ])
    await client.bootstrap()
    await expect(
      client.inviteMember(org, request('inviteMember'), operationId),
    ).rejects.toMatchObject({
      status: 428,
      ...(example(located('inviteMember').operation.responses['428']!) as object),
    })
    await expect(
      client.replaceMemberRoles(org, member, request('replaceMemberRoles'), etag, operationId),
    ).rejects.toMatchObject({
      status: 412,
      ...(example(located('replaceMemberRoles').operation.responses['412']!) as object),
    })
    await expect(client.acceptInvitation(request('acceptInvitation'))).rejects.toMatchObject({
      status: 403,
      ...(example(located('acceptInvitation').operation.responses['403']!) as object),
    })
    await expect(
      client.replaceMemberRoles(org, member, request('replaceMemberRoles'), etag, operationId),
    ).rejects.toMatchObject({
      status: 409,
      ...(example(
        located('replaceMemberRoles').operation.responses['409']!,
        'lastAdmin',
      ) as object),
    })
    verifyCalls()
  })

  it('拒绝缺失或弱 ETag，并在写入前拒绝无效版本', async () => {
    const pathParams = { organization_id: 'org-1', member_id: 'principal-1' }
    await Promise.all(
      [undefined, 'W/"weak"', '*'].map(async (etag) => {
        const { client, verifyCalls } = scenario([
          {
            id: 'getMemberRoles',
            status: 200,
            pathParams,
            ...(etag === undefined ? {} : { responseHeaders: { ETag: etag } }),
          },
        ])
        await expect(client.getMemberRoles('org-1', 'principal-1')).rejects.toMatchObject({
          code: 'invalid_response',
        })
        verifyCalls()
      }),
    )
    const { client, verifyCalls } = scenario([{ id: 'getBootstrap', status: 200 }])
    await client.bootstrap()
    await expect(
      client.replaceMemberRoles(
        'org-1',
        'principal-1',
        request('replaceMemberRoles'),
        'W/"weak"',
        '0195b4e2-0000-7000-8000-000000000001',
      ),
    ).rejects.toMatchObject({ code: 'invalid_etag' })
    verifyCalls()
  })
})
