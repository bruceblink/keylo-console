import { test, type Page } from '@playwright/test'

import { readJson } from './organization-response'
import {
  businessLogin,
  businessStep,
  businessWrite,
  button,
  openBusiness,
  selectBusinessOrganization,
  uniqueCode,
  withBusinessPage,
} from './real-business-browser'
import { required, requireStatus, responseFor } from './real-org-browser'

const organization = 'Keylo E2E Admin Organization'

async function approvalStep<T>(page: Page, name: string, action: () => Promise<T>) {
  // 只输出固定步骤名，避免记录账号、验证码和业务数据。
  process.stdout.write(`审批测试开始：${name}\n`)
  const result = await businessStep(page, name, action)
  process.stdout.write(`审批测试完成：${name}\n`)
  return result
}

async function openWorkflow(page: Page) {
  const [response] = await Promise.all([
    page.waitForResponse(
      (reply) =>
        reply.request().method() === 'GET' &&
        /\/organizations\/[^/]+\/approval-workflows\/announcement-publication$/.test(
          new URL(reply.url()).pathname,
        ),
    ),
    page.goto('/organization/approval-workflow'),
  ])
  requireStatus(response, 200)
  await page.getByRole('heading', { name: '公告审批流程', exact: true }).waitFor()
  return {
    path: new URL(response.url()).pathname.replace('/api/v1', ''),
    data: await readJson<{ active?: { version: number }; draft?: { reviewer_member_id: string } }>(
      response,
    ),
  }
}

async function disableWorkflow(page: Page) {
  const workflow = await openWorkflow(page)
  if (!workflow.data.active) {
    return
  }
  await button(page, '停用流程').click()
  await businessWrite(page, 'POST', `${workflow.path}/deactivation`, 200, () =>
    button(page, '确认操作').click(),
  )
  await page.getByText('未启用', { exact: true }).waitFor()
}

async function enableWorkflow(page: Page) {
  const workflow = await approvalStep(page, '读取审批流程', () => openWorkflow(page))
  if (workflow.data.active) {
    throw new Error('测试组织已启用审批流程，停止修改')
  }
  const selector = page.getByLabel('选择有审批权限的有效成员', { exact: true })
  const option = selector.locator('option').filter({ hasText: required('KEYLO_E2E_MFA_USERNAME') })
  await approvalStep(page, '查找有效审批成员', () => option.waitFor({ state: 'attached' }))
  const reviewer = await option.getAttribute('value')
  if (!reviewer) {
    throw new Error('缺少测试审批人')
  }
  if (workflow.data.draft?.reviewer_member_id !== reviewer) {
    await approvalStep(page, '保存流程草稿', async () => {
      await selector.selectOption(reviewer)
      await businessWrite(page, 'PUT', `${workflow.path}/draft`, 200, () =>
        button(page, '保存草稿').click(),
      )
    })
  }
  await approvalStep(page, '发布审批流程', async () => {
    await button(page, '发布流程').click()
    await businessWrite(page, 'POST', `${workflow.path}/publication`, 200, () =>
      button(page, '确认操作').click(),
    )
    await page.getByText(/已启用/).waitFor()
  })
}

async function requestPublication(page: Page) {
  const path = await approvalStep(page, '打开公告管理', () =>
    openBusiness(page, 'organization', 'announcements', '公告管理'),
  )
  const title = `合成审批公告 ${uniqueCode()}`
  await button(page, '创建').click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('标题', { exact: true }).fill(title)
  await dialog.getByLabel('正文', { exact: true }).fill('合成公告审批测试正文')
  await dialog.getByRole('button', { name: '保存', exact: true }).click()
  const created = await approvalStep(page, '保存公告草稿', () =>
    businessWrite(page, 'POST', path, 201, () => button(page, '确认变更').click()),
  )
  const { id } = await readJson<{ id: string }>(created)
  await page
    .getByRole('row')
    .filter({ hasText: title })
    .getByRole('button', { name: '查看详情' })
    .click()
  await dialog.getByRole('button', { name: '发布', exact: true }).click()
  await approvalStep(page, '核对直接发布要求审批', async () => {
    const denied = await responseFor(page, 'PUT', `${path}/${id}/status`, () =>
      button(page, '确认变更').click(),
    )
    requireStatus(denied, 409)
  })
  const result = await approvalStep(page, '提交公告审批', () =>
    businessWrite(page, 'POST', path.replace(/\/announcements$/, '/approvals'), 201, () =>
      button(page, '提交审批').click(),
    ),
  )
  const approval = await readJson<{ id: string }>(result)
  return {
    id,
    title,
    approvalId: approval.id,
    approvalsPath: path.replace(/\/announcements$/, '/approvals'),
  }
}

test('real business approvals', async ({ browser, baseURL }) => {
  test.setTimeout(800_000)
  await withBusinessPage(browser, baseURL, async (admin) => {
    await approvalStep(admin, '申请人登录并选择组织', async () => {
      await businessLogin(admin, 'admin')
      await selectBusinessOrganization(admin, organization)
    })
    await approvalStep(admin, '打开并启用公告审批流程', () => enableWorkflow(admin))
    try {
      const request = await approvalStep(admin, '创建公告并提交审批', () =>
        requestPublication(admin),
      )
      await withBusinessPage(browser, baseURL, async (reviewer) => {
        await approvalStep(reviewer, '审批人登录并选择组织', async () => {
          await businessLogin(reviewer, 'mfa')
          await selectBusinessOrganization(reviewer, organization)
        })
        await approvalStep(reviewer, '查看待办公告并验证批准', async () => {
          await reviewer.goto('/organization/approvals')
          await reviewer.getByRole('heading', { name: '审批', exact: true }).waitFor()
          await button(reviewer, '待我审批').click()
          const row = reviewer.getByRole('row').filter({ hasText: request.id })
          await row.getByRole('button', { name: '查看详情' }).click()
          const dialog = reviewer.getByRole('dialog')
          await dialog.getByText(request.title, { exact: true }).waitFor()
          await dialog.getByRole('button', { name: '批准', exact: true }).click()
          await businessWrite(
            reviewer,
            'POST',
            `${request.approvalsPath}/${request.approvalId}/decision`,
            200,
            () => button(reviewer, '确认操作').click(),
            true,
          )
        })
      })
      // 重新登录申请人，核对批准后由申请人执行。
      await withBusinessPage(browser, baseURL, async (requester) => {
        await approvalStep(requester, '申请人执行并核对已发布公告', async () => {
          await businessLogin(requester, 'admin')
          await selectBusinessOrganization(requester, organization)
          await requester.goto('/organization/approvals')
          const row = requester.getByRole('row').filter({ hasText: request.id })
          await row.getByRole('button', { name: '查看详情' }).click()
          await button(requester, '执行发布').click()
          await businessWrite(
            requester,
            'POST',
            `${request.approvalsPath}/${request.approvalId}/execution`,
            200,
            () => button(requester, '确认操作').click(),
          )
          await requester.goto('/announcements')
          await requester.getByRole('heading', { name: request.title, exact: true }).waitFor()
        })
      })
    } finally {
      await approvalStep(admin, '停用公告审批流程', () => disableWorkflow(admin))
    }
  })
})
