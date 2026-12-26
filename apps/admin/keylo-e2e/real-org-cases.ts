import { randomUUID } from 'node:crypto'

import { test, type Page } from '@playwright/test'

import {
  auditOperation,
  auditFailedInvitation,
  changeAdminRole,
  checkOwnPermissions,
  invite,
  historicalRoleAudit,
  refreshOwnPermissions,
} from './real-org-actions'
import {
  newPage,
  required,
  responseFor,
  requireStatus,
  signIn,
  signOut,
  step,
  verifySessionReload,
  withOrgBrowser,
} from './real-org-browser'
import { lostInvitation } from './real-org-loss'
import {
  assertMailboxEmpty,
  mailStopped,
  memberEmail,
  removeInvitation,
  takeInvitation,
} from './real-org-mail'
import { checkOrganizationPages, checkRoleSelection } from './real-org-pages'
import { lastAdminProtection } from './real-org-protection'

function explicitGrep(args: string[], title: string) {
  return args.some(
    (arg, index) =>
      ((arg === '--grep' || arg === '-g') && args[index + 1] === title) ||
      arg === `--grep=${title}`,
  )
}

type MemberIdentity = { email: string; username: string }

function configuredMember(): MemberIdentity {
  return { email: memberEmail(), username: required('KEYLO_E2E_MEMBER_USERNAME') }
}

async function accept(
  page: Page,
  invitation: { credential: string; id: string },
  member: MemberIdentity,
) {
  if (page.url() === 'about:blank') {
    await page.goto('/sign-in')
  }
  if (new URL(page.url()).pathname !== '/sign-in') {
    throw new Error('接受邀请前应处于登录页面')
  }
  await page.getByRole('link', { name: '接受邀请', exact: true }).click()
  await page.getByRole('heading', { name: '接受邀请', exact: true }).waitFor()
  await page.getByLabel('邀请凭据', { exact: true }).fill(invitation.credential)
  await page.getByLabel('用户名', { exact: true }).fill(member.username)
  await page.getByLabel('新密码', { exact: true }).fill(required('KEYLO_E2E_MEMBER_PASSWORD'))
  const response = await responseFor(page, 'POST', '/invitations/accept', () =>
    page.getByRole('button', { name: '创建账号并加入', exact: true }).click(),
  )
  requireStatus(response, 201)
  await removeInvitation(invitation.id, member.email)
  await page.getByRole('button', { name: '登录', exact: true }).waitFor()
  await page.goto('/setup/account')
  await page.getByRole('button', { name: '登录', exact: true }).waitFor()
}

async function verifyMember(page: Page, admin: boolean, username?: string) {
  await signIn(page, true, username)
  await checkOwnPermissions(page, admin)
  await refreshOwnPermissions(page, admin)
  if (!admin) {
    await page.goto('/organization/members')
    await page
      .getByText(/没有权限|无权|权限不足/)
      .first()
      .waitFor()
    if (await page.getByRole('button', { name: '邀请成员' }).isVisible()) {
      throw new Error('普通成员可执行管理操作')
    }
  }
}

async function checkRoleResult(
  page: Page,
  result: Awaited<ReturnType<typeof changeAdminRole>>,
  enable: boolean,
) {
  await step(
    '核对角色操作审计',
    async () => {
      if (result) {
        await auditOperation(page, result.id, enable)
      } else {
        await historicalRoleAudit(page, required('KEYLO_E2E_MEMBER_USERNAME'), enable)
      }
    },
    page,
  )
  await step(
    '重新打开成员并核对角色',
    () => checkRoleSelection(page, required('KEYLO_E2E_MEMBER_USERNAME'), enable),
    page,
  )
}

async function runOrganization(page: Page, member: MemberIdentity) {
  await step('检查合成收件人邮箱为空', () => assertMailboxEmpty(member.email), page)
  await step(
    '管理员登录并选择组织',
    async () => {
      await signIn(page)
      await verifySessionReload(page)
      await checkOwnPermissions(page, true)
      await checkOrganizationPages(page, required('KEYLO_E2E_USERNAME'))
    },
    page,
  )
  let invitation: Awaited<ReturnType<typeof takeInvitation>> | undefined
  await step(
    '发送邀请',
    async () => {
      await invite(page, member.email)
    },
    page,
  )
  await step(
    '从本机邮件服务读取凭据',
    async () => {
      invitation = await takeInvitation(member.email)
    },
    page,
  )
  await step(
    '管理员退出并由收件人接受邀请',
    async () => {
      await signOut(page)
      if (!invitation) {
        throw new Error('缺少测试邀请')
      }
      await accept(page, invitation, member)
      invitation = undefined
    },
    page,
  )
  await step(
    '成员登录并核对本人权限和管理页拒绝',
    () => verifyMember(page, false, member.username),
    page,
  )
  await step('成员退出', () => signOut(page), page)
}

function registerInvitationTests() {
  test('real organization invitation and member access', async ({ baseURL }) => {
    await withOrgBrowser(baseURL, async (_browser, page) => {
      await runOrganization(page, configuredMember())
    })
  })

  test('real joins new synthetic member', async ({ baseURL }, testInfo) => {
    test.skip(
      !explicitGrep(testInfo.config.argv, 'real joins'),
      '仅在明确指定 real joins 时创建合成成员',
    )
    const suffix = randomUUID().replaceAll('-', '')
    const member = { email: `member-${suffix}@example.test`, username: `member-${suffix}` }
    await withOrgBrowser(baseURL, async (_browser, page) => runOrganization(page, member))
  })

  test('real retry accept existing invitation', async ({ baseURL }, testInfo) => {
    test.skip(
      !explicitGrep(testInfo.config.argv, 'real retry'),
      '仅在明确指定 real retry 时恢复已有邀请',
    )
    await withOrgBrowser(baseURL, async (_browser, page) => {
      let invitation: Awaited<ReturnType<typeof takeInvitation>> | undefined
      await step(
        '读取已有唯一邀请',
        async () => {
          invitation = await takeInvitation()
        },
        page,
      )
      await step(
        '接受已有邀请并清理邮件',
        async () => {
          if (!invitation) {
            throw new Error('缺少测试邀请')
          }
          await accept(page, invitation, configuredMember())
          invitation = undefined
        },
        page,
      )
      await step('成员登录并核对本人权限和管理页拒绝', () => verifyMember(page, false), page)
      await step('成员退出', () => signOut(page), page)
    })
  })
}

function registerRoleTests() {
  test('real grant organization administrator and audit', async ({ baseURL }) => {
    await withOrgBrowser(baseURL, async (_browser, page) => {
      await step('管理员登录并选择组织', () => signIn(page), page)
      let result: Awaited<ReturnType<typeof changeAdminRole>> = undefined
      await step(
        '授予成员管理角色',
        async () => {
          result = await changeAdminRole(page, required('KEYLO_E2E_MEMBER_USERNAME'), true)
        },
        page,
      )
      await checkRoleResult(page, result, true)
      await step('管理员退出', () => signOut(page), page)
      await step('成员登录并核对管理权限', () => verifyMember(page, true), page)
      await step('成员退出', () => signOut(page), page)
    })
  })

  test('real revoke organization administrator and protect last administrator', async ({
    baseURL,
  }) => {
    await withOrgBrowser(baseURL, async (browser, admin, url) => {
      await step('管理员登录并选择组织', () => signIn(admin), admin)
      const member = await newPage(browser, url)
      try {
        let wasAdmin = false
        await step(
          '成员登录并记录当前权限',
          async () => {
            await signIn(member.page, true)
            await member.page.goto('/setup/account')
            await member.page.getByRole('heading', { name: '个人账户' }).waitFor()
            wasAdmin = await member.page.getByText('修改成员角色', { exact: true }).isVisible()
          },
          member.page,
        )
        let result: Awaited<ReturnType<typeof changeAdminRole>> = undefined
        await step(
          '撤销管理角色',
          async () => {
            result = await changeAdminRole(admin, required('KEYLO_E2E_MEMBER_USERNAME'), false)
            if (wasAdmin !== Boolean(result)) {
              throw new Error('成员原权限与角色状态不一致')
            }
          },
          admin,
        )
        await checkRoleResult(admin, result, false)
        await step(
          '刷新成员会话并核对权限已撤销',
          async () => {
            await refreshOwnPermissions(member.page, false)
            await member.page.goto('/organization/members')
            await member.page
              .getByText(/没有权限|无权|权限不足/)
              .first()
              .waitFor()
          },
          member.page,
        )
        await step(
          '验证最后管理员保护',
          async () => {
            await lastAdminProtection(admin)
          },
          admin,
        )
        await step(
          '成员和管理员退出',
          async () => {
            await signOut(member.page)
            await signOut(admin)
          },
          admin,
        )
      } finally {
        await member.context.close()
      }
    })
  })
}

function registerFailureTest() {
  test('real failure invitation delivery and audit', async ({ baseURL }, testInfo) => {
    test.skip(
      !explicitGrep(testInfo.config.argv, 'real failure'),
      '仅在明确指定 --grep real failure 时检查停用的邮件服务',
    )
    let stopped = false
    await step('确认本机邮件服务拒绝连接', async () => {
      stopped = await mailStopped()
    })
    test.skip(!stopped, '本机邮件服务未明确停止，跳过交付失败测试')
    await withOrgBrowser(baseURL, async (_browser, page) => {
      await step('管理员登录并选择组织', () => signIn(page), page)
      let id = ''
      await step(
        '核对邀请交付失败',
        async () => {
          id = await invite(page, `failed-${randomUUID()}@example.test`, true)
        },
        page,
      )
      await step('核对邀请失败审计', () => auditFailedInvitation(page, id), page)
      await step('管理员退出', () => signOut(page), page)
    })
  })
}

function registerLossTest() {
  test('real audit recovers a lost invitation response', async ({ baseURL }, testInfo) => {
    test.skip(
      !explicitGrep(testInfo.config.argv, 'real audit'),
      '仅在明确指定 real audit 时测试响应丢失',
    )
    let stopped = false
    await step('确认本机邮件服务拒绝连接', async () => {
      stopped = await mailStopped()
    })
    test.skip(!stopped, '本机邮件服务未明确停止，跳过响应丢失测试')
    await withOrgBrowser(baseURL, async (_browser, page) => {
      await step('管理员登录并选择组织', () => signIn(page), page)
      let id = ''
      await step(
        '核对邀请响应丢失后的原操作回执',
        async () => {
          id = await lostInvitation(page, `failed-${randomUUID()}@example.test`)
        },
        page,
      )
      await step('核对邀请失败审计', () => auditFailedInvitation(page, id), page)
      await step('管理员退出', () => signOut(page), page)
    })
  })
}

test.describe('组织管理真实验收', () => {
  test.describe.configure({ timeout: 800_000 })
  registerInvitationTests()
  registerRoleTests()
  registerFailureTest()
  registerLossTest()
})
