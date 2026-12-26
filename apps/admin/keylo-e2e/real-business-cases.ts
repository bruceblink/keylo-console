import { test, type Page } from '@playwright/test'

import { readJson } from './organization-response'
import {
  businessLogin,
  businessStep,
  businessWrite,
  button,
  createDictionary,
  dictionaryDetail,
  openBusiness,
  selectBusinessOrganization,
  uniqueCode,
  verifyWorkbench,
  withBusinessPage,
} from './real-business-browser'
import { readLimit, resetLimit, setLimit } from './real-business-parameters'
import { verifyConflict, verifyLostResponse } from './real-business-recovery'
import { newPage, operationId, requireStatus, required, responseFor } from './real-org-browser'

const adminOrganization = 'Keylo E2E Admin Organization'
const memberOrganization = 'Keylo E2E Member Organization'

async function platformAudit(page: Page, id: string) {
  await openBusiness(page, 'platform', 'audit-events', '平台审计')
  await page.getByLabel('操作 ID', { exact: true }).fill(id)
  const response = await responseFor(page, 'GET', '/platform/audit-events', () =>
    button(page, '查询').click(),
  )
  requireStatus(response, 200)
  const data = await readJson<{
    items: { operation_id: string; action: string; result: string }[]
  }>(response)
  if (
    !data.items.some(
      (item) =>
        item.operation_id === id &&
        item.action === 'dictionary.create' &&
        item.result === 'success',
    )
  ) {
    throw new Error('平台审计未找到字典操作')
  }
  await button(page, '查看详情').first().click()
  await page.getByRole('dialog').getByText('dictionary.create', { exact: true }).waitFor()
  await page.keyboard.press('Escape')
}

async function changeMemberRole(page: Page, enable: boolean) {
  await openBusiness(page, 'organization', 'members', '组织成员')
  const member = page.getByRole('row').filter({ hasText: required('KEYLO_E2E_MEMBER_USERNAME') })
  const [detail] = await Promise.all([
    page.waitForResponse(
      (reply) =>
        reply.request().method() === 'GET' &&
        /\/members\/[^/]+\/roles$/.test(new URL(reply.url()).pathname),
    ),
    member.getByRole('button', { name: /管理角色/ }).click(),
  ])
  requireStatus(detail, 200)
  const role = page.getByRole('checkbox', { name: /组织管理员/ })
  if ((await role.isChecked()) === enable) {
    await page.keyboard.press('Escape')
    return
  }
  await role.setChecked(enable)
  await button(page, '核对变更').click()
  const path = new URL(detail.url()).pathname.replace('/api/v1', '')
  const result = await businessWrite(page, 'PUT', path, 200, () => button(page, '确认变更').click())
  await page.getByText('角色已更新', { exact: true }).waitFor()
  const id = operationId(result)
  await openBusiness(page, 'organization', 'audit-events', '组织审计')
  await page.getByLabel('操作 ID', { exact: true }).fill(id)
  const audit = await responseFor(
    page,
    'GET',
    path.replace(/\/members\/[^/]+\/roles$/, '/audit-events'),
    () => button(page, '查询').click(),
  )
  requireStatus(audit, 200)
  const data = await readJson<{
    items: { operation_id: string; role_change?: { after: string[] } }[]
  }>(audit)
  if (
    !data.items.some(
      (item) =>
        item.operation_id === id &&
        item.role_change?.after.includes('keylo-console-org-admin') === enable,
    )
  ) {
    throw new Error('角色审计不符合预期')
  }
}

async function announcementLifecycle(page: Page) {
  const path = await openBusiness(page, 'organization', 'announcements', '公告管理')
  const title = `合成公告 ${uniqueCode()}`
  const body = '第一行\n第二行 <b>纯文本</b>'
  await button(page, '创建').click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('标题', { exact: true }).fill(title)
  await dialog.getByLabel('正文', { exact: true }).fill(body)
  await dialog.getByRole('button', { name: '保存', exact: true }).click()
  const created = await businessWrite(page, 'POST', path, 201, () =>
    button(page, '确认变更').click(),
  )
  const { id } = await readJson<{ id: string }>(created)
  const row = page.getByRole('row').filter({ hasText: title })
  await row.getByRole('button', { name: '查看详情', exact: true }).click()
  await dialog.getByRole('button', { name: '发布', exact: true }).click()
  await businessWrite(page, 'PUT', `${path}/${id}/status`, 200, () =>
    button(page, '确认变更').click(),
  )
  await page.goto('/setup/admin')
  await page.getByRole('heading', { name: title, exact: true }).waitFor()
  await page.goto('/announcements')
  const card = page.getByRole('article').filter({ hasText: title })
  await card.getByRole('button', { name: '查看详情', exact: true }).click()
  await dialog.getByText(body, { exact: true }).waitFor()
  if (await dialog.locator('b').count()) {
    throw new Error('公告正文被解析为 HTML')
  }
  await page.keyboard.press('Escape')
  await openBusiness(page, 'organization', 'announcements', '公告管理')
  await page
    .getByRole('row')
    .filter({ hasText: title })
    .getByRole('button', { name: '查看详情', exact: true })
    .click()
  await dialog.getByRole('button', { name: '撤回', exact: true }).click()
  await businessWrite(page, 'PUT', `${path}/${id}/status`, 200, () =>
    button(page, '确认变更').click(),
  )
  const [published] = await Promise.all([
    page.waitForResponse((reply) => {
      const path = new URL(reply.url()).pathname
      return (
        reply.request().method() === 'GET' &&
        /^\/api\/v1\/organizations\/[^/]+\/published-announcements$/.test(path)
      )
    }),
    page.goto('/announcements'),
  ])
  requireStatus(published, 200)
  const visible = await readJson<{ items: { title: string }[] }>(published)
  await page.getByRole('heading', { name: '公告', exact: true }).waitFor()
  if (visible.items.length) {
    await page.getByRole('heading', { name: visible.items[0]!.title, exact: true }).waitFor()
  } else {
    await page.getByText('暂无可阅读的公告。', { exact: true }).waitFor()
  }
  if (await page.getByRole('heading', { name: title, exact: true }).isVisible()) {
    throw new Error('撤回公告仍在读者列表')
  }
}

async function verifyWorkbenchLanguage(page: Page) {
  await businessStep(page, '核对工作台英文和中文切换', async () => {
    await button(page, '切换语言').click()
    await page.getByRole('menuitem', { name: 'English', exact: true }).click()
    await page.locator('html[lang="en"]').waitFor()
    await page.getByRole('heading', { name: 'Workbench', exact: true }).waitFor()
    if (new URL(page.url()).pathname !== '/setup/admin') {
      throw new Error('英文切换后页面路径变化')
    }
    await button(page, 'Switch language').click()
    await page.getByRole('menuitem', { name: '简体中文', exact: true }).click()
    await page.locator('html[lang="zh-CN"]').waitFor()
    await page.getByRole('heading', { name: '工作台', exact: true }).waitFor()
    if (new URL(page.url()).pathname !== '/setup/admin') {
      throw new Error('中文切换后页面路径变化')
    }
  })
}

test('real business platform', async ({ browser, baseURL }) => {
  test.setTimeout(800_000)
  await withBusinessPage(browser, baseURL, async (page) => {
    await businessLogin(page, 'platform')
    await verifyWorkbench(page, 'platform')
    if (await page.getByRole('link', { name: '组织成员', exact: true }).count()) {
      throw new Error('平台账号不应显示组织管理入口')
    }
    const path = await businessStep(page, '打开平台字典', () =>
      openBusiness(page, 'platform', 'dictionaries', '字典管理'),
    )
    const code = uniqueCode()
    const created = await businessStep(page, '创建平台字典', () =>
      createDictionary(page, path, code),
    )
    await businessStep(page, '核对公开字典预览', async () => {
      await dictionaryDetail(page, code)
      const preview = await responseFor(page, 'GET', `/public/dictionaries/${code}`, () =>
        button(page, '公开内容预览').click(),
      )
      requireStatus(preview, 200)
      await page
        .getByRole('dialog')
        .getByText(/合成选项/)
        .waitFor()
      await page.keyboard.press('Escape')
    })
    await businessStep(page, '核对平台审计', () => platformAudit(page, operationId(created)))
    if (!baseURL) {
      throw new Error('缺少本机测试站点')
    }
    await businessStep(page, '核对双窗口版本冲突', () =>
      verifyConflict(browser, baseURL, page, path),
    )
    await businessStep(page, '核对响应丢失后的操作回执', async () => {
      await page.keyboard.press('Escape')
      await openBusiness(page, 'platform', 'dictionaries', '字典管理')
      await verifyLostResponse(page, path)
    })
  })
})

test('real business organization', async ({ browser, baseURL }) => {
  test.setTimeout(800_000)
  await withBusinessPage(browser, baseURL, async (page) => {
    await businessLogin(page, 'admin')
    await selectBusinessOrganization(page, adminOrganization)
    await verifyWorkbench(page, 'organization')
    if (!baseURL) {
      throw new Error('缺少本机测试站点')
    }
    const platform = await newPage(browser, baseURL)
    try {
      await businessLogin(platform.page, 'platform')
      const original = await readLimit(platform.page, 'platform')
      const previous = await readLimit(page, 'organization')
      await setLimit(platform.page, 'platform', original.value === 1 ? 2 : 1, true)
      try {
        await setLimit(page, 'organization', 3)
        await resetLimit(page)
      } finally {
        if (previous.overridden) {
          await setLimit(page, 'organization', previous.value)
        }
        await setLimit(platform.page, 'platform', original.value, original.overridable)
      }
    } finally {
      await platform.context.close()
    }
    await announcementLifecycle(page)
    await changeMemberRole(page, true)
    try {
      await selectBusinessOrganization(page, memberOrganization)
      await page.goto('/setup/admin')
      await page.getByText(`当前组织: ${memberOrganization}`, { exact: true }).waitFor()
    } finally {
      await selectBusinessOrganization(page, adminOrganization)
      await changeMemberRole(page, false)
    }
  })
})

test('real business member', async ({ browser, baseURL }) => {
  test.setTimeout(800_000)
  await withBusinessPage(browser, baseURL, async (page) => {
    await businessLogin(page, 'member')
    await selectBusinessOrganization(page, adminOrganization)
    await page.setViewportSize({ width: 375, height: 740 })
    await page.goto('/announcements')
    await page.getByRole('heading', { name: '公告', exact: true }).waitFor()
    await page.goto('/organization/dictionaries')
    await page.getByText('当前账号无权访问此页面。请联系组织管理员。', { exact: true }).waitFor()
    if (await page.getByRole('button', { name: '创建', exact: true }).count()) {
      throw new Error('普通成员可创建字典')
    }
    await page.goto('/setup/admin')
    await page.getByRole('heading', { name: '工作台', exact: true }).waitFor()
    if (
      !(await page.evaluate(
        () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
      ))
    ) {
      throw new Error('窄屏存在横向溢出')
    }
    await button(page, '展开导航').click()
    if (await page.getByRole('link', { name: '字典管理', exact: true }).count()) {
      throw new Error('普通成员看到管理入口')
    }
    await verifyWorkbenchLanguage(page)
  })
})

test('real business mfa', async ({ browser, baseURL }) => {
  test.setTimeout(800_000)
  await withBusinessPage(browser, baseURL, async (page) => {
    await businessLogin(page, 'mfa')
    await selectBusinessOrganization(page, adminOrganization)
    const path = await openBusiness(page, 'organization', 'dictionaries', '字典管理')
    await createDictionary(page, path, uniqueCode(), true)
    await page.getByText('变更已完成。', { exact: true }).waitFor()
  })
})
