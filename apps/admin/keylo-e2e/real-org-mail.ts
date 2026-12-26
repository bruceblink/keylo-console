import { setTimeout as delay } from 'node:timers/promises'

function required(name: string) {
  const value = process.env[name]
  if (!value) {
    throw new Error('缺少真实组织测试配置')
  }
  return value
}

export function memberEmail() {
  return validateMemberEmail(required('KEYLO_E2E_MEMBER_EMAIL'))
}

function validateMemberEmail(email: string) {
  if (!/^member-[0-9a-f]{32}@example\.test$/.test(email)) {
    throw new Error('收件人不符合测试格式')
  }
  return email
}

function mailBase() {
  const url = new URL(required('KEYLO_E2E_MAILPIT_URL'))
  if (
    url.protocol !== 'http:' ||
    url.hostname !== '127.0.0.1' ||
    !url.port ||
    url.username ||
    url.password ||
    url.pathname !== '/' ||
    url.search ||
    url.hash
  ) {
    throw new Error('邮件测试服务必须使用明确的本机 HTTP 地址')
  }
  return url
}

// 只将连接被拒绝认定为本机邮件服务已停止。
export async function mailStopped() {
  const url = new URL('readyz', mailBase())
  try {
    await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(5000) })
    return false
  } catch (error) {
    const cause = error instanceof Error ? error.cause : undefined
    return (
      typeof cause === 'object' &&
      cause !== null &&
      'code' in cause &&
      cause.code === 'ECONNREFUSED'
    )
  }
}

async function mailRequest(url: URL, init?: RequestInit): Promise<unknown> {
  try {
    const response = await fetch(url, {
      ...init,
      redirect: 'error',
      signal: AbortSignal.timeout(5000),
    })
    if (!response.ok) {
      throw new Error('邮件测试请求失败')
    }
    if (
      init?.method !== 'DELETE' &&
      response.headers.get('content-type')?.split(';', 1)[0].trim().toLowerCase() !==
        'application/json'
    ) {
      throw new Error('邮件测试响应类型错误')
    }
    return init?.method === 'DELETE' ? undefined : await response.json()
  } catch {
    throw new Error('邮件测试请求失败')
  }
}

type Message = { ID: string; To?: { Address?: string }[]; Text?: string }

async function matchingIds(base: URL, email: string) {
  const url = new URL('api/v1/search', base)
  url.searchParams.set('query', `to:${email}`)
  const data = (await mailRequest(url)) as { messages?: Message[] }
  if (!Array.isArray(data.messages)) {
    throw new Error('邮件搜索响应无效')
  }
  return data.messages
    .filter((message) => message.To?.some((item) => item.Address?.toLowerCase() === email))
    .map((message) => message.ID)
    .filter((id) => typeof id === 'string' && /^[A-Za-z0-9-]+$/.test(id))
}

export async function assertMailboxEmpty(email = memberEmail()) {
  if ((await matchingIds(mailBase(), validateMemberEmail(email))).length) {
    throw new Error('测试收件人已有邮件')
  }
}

async function waitForIds(base: URL, email: string, attempts: number): Promise<string[]> {
  const ids = await matchingIds(base, email)
  if (ids.length || attempts <= 1) {
    return ids
  }
  await delay(250)
  return waitForIds(base, email, attempts - 1)
}

// 先读取唯一邮件。接受成功后再删除，失败时保留邮件供恢复。
export async function takeInvitation(email = memberEmail()) {
  const base = mailBase()
  validateMemberEmail(email)
  const ids = await waitForIds(base, email, 40)
  if (ids.length !== 1) {
    throw new Error('未找到唯一测试邀请邮件')
  }
  const message = (await mailRequest(new URL(`api/v1/message/${ids[0]}`, base))) as Message
  if (message.ID !== ids[0] || !message.To?.some((item) => item.Address?.toLowerCase() === email)) {
    throw new Error('测试邀请邮件收件人不匹配')
  }
  const prefix = '邀请凭据 / Invitation credential: '
  const lines = (message.Text ?? '').split(/\r?\n/).filter((line) => line.startsWith(prefix))
  const credential = lines[0]?.slice(prefix.length).trim()
  if (lines.length !== 1 || !credential) {
    throw new Error('测试邀请邮件格式无效')
  }
  return { credential, id: ids[0] }
}

export async function removeInvitation(id: string, email = memberEmail()) {
  const base = mailBase()
  const ids = await matchingIds(base, validateMemberEmail(email))
  if (ids.length !== 1 || ids[0] !== id) {
    throw new Error('测试邀请邮件标识不匹配')
  }
  await mailRequest(new URL('api/v1/messages', base), {
    method: 'DELETE',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ IDs: [id] }),
  })
}
