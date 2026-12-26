import { type Page } from '@playwright/test'

import { readJson } from './organization-response'
import { businessWrite, button, openBusiness } from './real-business-browser'
import { requireStatus, responseFor } from './real-org-browser'

const key = 'workbench.announcement_limit'
type Parameter = { value: number; overridable: boolean; overridden: boolean }

async function openParameter(page: Page, scope: 'platform' | 'organization') {
  const path = await openBusiness(page, scope, 'parameters', '参数管理')
  const row = page.getByRole('row').filter({ hasText: key })
  const detail = await responseFor(page, 'GET', `${path}/${key}`, () =>
    row.getByRole('button', { name: '查看详情', exact: true }).click(),
  )
  requireStatus(detail, 200)
  return { path: `${path}/${key}`, value: await readJson<Parameter>(detail) }
}

export async function readLimit(page: Page, scope: 'platform' | 'organization') {
  const parameter = await openParameter(page, scope)
  await page.keyboard.press('Escape')
  await page.getByRole('dialog').waitFor({ state: 'hidden' })
  return parameter.value
}

export async function setLimit(
  page: Page,
  scope: 'platform' | 'organization',
  value: number,
  overridable?: boolean,
) {
  const parameter = await openParameter(page, scope)
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: '编辑', exact: true }).click()
  await dialog.getByLabel('值', { exact: true }).fill(String(value))
  if (scope === 'platform' && overridable !== undefined) {
    await dialog.getByLabel('允许组织覆盖', { exact: true }).setChecked(overridable)
  }
  await dialog.getByRole('button', { name: '保存', exact: true }).click()
  await businessWrite(page, 'PUT', parameter.path, 200, () => button(page, '确认变更').click())
  return parameter.value
}

export async function resetLimit(page: Page) {
  const parameter = await openParameter(page, 'organization')
  if (!parameter.value.overridden) {
    throw new Error('组织参数未覆盖')
  }
  await page.getByRole('dialog').getByRole('button', { name: '恢复继承', exact: true }).click()
  await businessWrite(page, 'PUT', parameter.path, 200, () => button(page, '确认变更').click())
}
