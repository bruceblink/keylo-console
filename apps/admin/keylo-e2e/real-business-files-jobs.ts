import { readFile } from 'node:fs/promises'

import { test, type Page } from '@playwright/test'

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
  withBusinessPage,
} from './real-business-browser'
import { requireStatus, responseFor } from './real-org-browser'

const organization = 'Keylo E2E Admin Organization'

async function transferStep<T>(page: Page, name: string, action: () => Promise<T>) {
  // 固定步骤名帮助定位失败，不输出表单值、路径标识或响应正文。
  process.stdout.write(`文件任务测试开始：${name}\n`)
  const result = await businessStep(page, name, action)
  process.stdout.write(`文件任务测试完成：${name}\n`)
  return result
}

async function findDictionary(page: Page, code: string) {
  const row = page.getByRole('row').filter({ hasText: code })
  async function findOnPage(number: number): Promise<boolean> {
    await page.getByText(new RegExp(`^第 ${number} / \\d+ 页$`)).waitFor()
    if (await row.count()) {
      await dictionaryDetail(page, code)
      return true
    }
    const next = page.getByRole('button', { name: '下一页', exact: true })
    if (number >= 100 || (await next.isDisabled())) {
      return false
    }
    await next.click()
    return findOnPage(number + 1)
  }
  if (await findOnPage(1)) {
    return
  }
  throw new Error('未找到测试字典')
}

async function waitForJob(page: Page, code: string, kind: string) {
  const row = page.getByRole('row').filter({ hasText: code }).filter({ hasText: kind })
  await row.getByRole('cell', { name: '已成功', exact: true }).waitFor({ timeout: 90_000 })
  await row.getByRole('button', { name: '查看详情', exact: true }).click()
  await page.getByRole('dialog').getByText('已成功', { exact: true }).waitFor()
}

/** 使用真实页面和统一 API，验证导入、导出、下载及普通成员权限。 */
export function registerRealBusinessFilesJobs() {
  test('real business files and jobs', async ({ browser, baseURL }) => {
    test.setTimeout(800_000)
    await withBusinessPage(browser, baseURL, async (page) => {
      await transferStep(page, '管理员登录', () => businessLogin(page, 'admin'))
      await transferStep(page, '选择管理员组织', () =>
        selectBusinessOrganization(page, organization),
      )
      const code = uniqueCode()
      const dictionaries = await transferStep(page, '打开组织字典', () =>
        openBusiness(page, 'organization', 'dictionaries', '字典管理'),
      )
      await transferStep(page, '创建导入测试字典', () => createDictionary(page, dictionaries, code))
      const org = dictionaries.replace(/\/dictionaries$/, '')

      await transferStep(page, '上传合成 CSV 文件', async () => {
        await transferStep(page, '打开文件管理', () =>
          openBusiness(page, 'organization', 'files', '文件管理'),
        )
        await transferStep(page, '打开上传窗口', () => button(page, '上传文件').click())
        const csv =
          'dictionary_code,dictionary_name,dictionary_enabled,dictionary_public,position,value,label,enabled,is_public\n' +
          `${code},合成导入字典,true,false,1,imported,合成导入选项,true,true\n`
        await transferStep(page, '选择 CSV 文件', () =>
          page
            .getByRole('dialog')
            .getByLabel('文件', { exact: true })
            .setInputFiles({
              name: `${code}.csv`,
              mimeType: 'text/csv',
              buffer: Buffer.from(csv),
            }),
        )
        await transferStep(page, '等待上传响应', () =>
          businessWrite(page, 'POST', `${org}/files`, 201, () =>
            transferStep(page, '点击上传', () =>
              page
                .getByRole('dialog')
                .getByRole('button', { name: '上传文件', exact: true })
                .click(),
            ),
          ),
        )
        await transferStep(page, '核对上传成功提示', () =>
          page.getByRole('status').filter({ hasText: '变更已完成。' }).waitFor(),
        )
      })
      await transferStep(page, '预检并确认字典导入', async () => {
        await transferStep(page, '打开导入字典', async () => {
          await openBusiness(page, 'organization', 'dictionaries', '字典管理')
          await findDictionary(page, code)
        })
        await transferStep(page, '打开导入窗口', () => button(page, '导入 CSV').click())
        const row = page.getByRole('row').filter({ hasText: `${code}.csv` })
        await transferStep(page, '选择导入文件', () =>
          row.getByRole('button', { name: '选择 CSV 文件', exact: true }).click(),
        )
        await transferStep(page, '预检 CSV 文件', async () => {
          const preview = await responseFor(page, 'POST', `${org}/jobs/import-preview`, () =>
            button(page, '预检导入').click(),
          )
          requireStatus(preview, 200)
          await page.getByRole('heading', { name: '导入内容', exact: true }).waitFor()
        })
        await transferStep(page, '确认字典导入', () =>
          businessWrite(page, 'POST', `${org}/jobs`, 202, () =>
            page.getByRole('dialog').getByRole('button', { name: '确认变更', exact: true }).click(),
          ),
        )
        await transferStep(page, '核对导入提交提示', () =>
          page.getByRole('status').filter({ hasText: '变更已完成。' }).waitFor(),
        )
      })
      await transferStep(page, '核对导入结果和字典内容', async () => {
        await page.goto('/organization/dictionary-jobs')
        await page.getByRole('heading', { name: '字典导入导出任务', exact: true }).waitFor()
        await waitForJob(page, code, '导入 CSV')
        await page.keyboard.press('Escape')
        await openBusiness(page, 'organization', 'dictionaries', '字典管理')
        await findDictionary(page, code)
        await page
          .getByRole('dialog')
          .getByText(/合成导入选项/)
          .waitFor()
      })
      await transferStep(page, '导出字典并下载结果', async () => {
        await button(page, '导出 CSV').click()
        await businessWrite(page, 'POST', `${org}/jobs`, 202, () =>
          button(page, '确认变更').click(),
        )
        await page.getByText('变更已完成。', { exact: true }).waitFor()
        await page.goto('/organization/dictionary-jobs')
        await page.getByRole('heading', { name: '字典导入导出任务', exact: true }).waitFor()
        await waitForJob(page, code, '导出 CSV')
        const [download] = await Promise.all([
          page.waitForEvent('download'),
          button(page, '下载结果').click(),
        ])
        const path = await download.path()
        if (!path || !(await readFile(path, 'utf8')).includes('合成导入选项')) {
          throw new Error('下载结果与导入内容不一致')
        }
      })
    })
    await withBusinessPage(browser, baseURL, async (page) => {
      await transferStep(page, '普通成员登录', () => businessLogin(page, 'member'))
      await transferStep(page, '选择普通成员组织', () =>
        selectBusinessOrganization(page, organization),
      )
      await transferStep(page, '核对普通成员不能访问文件和任务', async () => {
        async function check(route: string) {
          await page.goto(`/organization/${route}`)
          await page
            .getByText('当前账号无权访问此页面。请联系组织管理员。', { exact: true })
            .waitFor()
        }
        await check('files')
        await check('dictionary-jobs')
      })
    })
  })
}
