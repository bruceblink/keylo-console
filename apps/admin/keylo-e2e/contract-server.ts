import { type Page, type Request, type Route } from '@playwright/test'

export type Reply = { status: number; json: unknown; headers?: Record<string, string> }
type Handler = (request: Request) => Reply | undefined

const first = { id: 'org-first', name: 'First organization' }
const second = { id: 'org-second', name: 'Second organization' }
const permission = 'organization.members.roles.write'

export function failure(status: number, code: string, extra: Record<string, unknown> = {}): Reply {
  return {
    status,
    json: { code, message: 'INTERNAL_DATABASE_DETAIL', request_id: 'test-request', ...extra },
    ...(status === 429 ? { headers: { 'Retry-After': '2' } } : {}),
  }
}

// 模拟统一接口的响应。所有未列出的 API 请求都会使测试失败。
export class ContractServer {
  installation: 'ready' | 'setup_required' | 'unavailable' = 'ready'
  signedIn = false
  selected: string | undefined = first.id
  calls: string[] = []
  unexpected: string[] = []
  private handlers = new Map<string, Handler>()

  override(method: string, path: string, handler: Handler) {
    this.handlers.set(`${method} /api/v1${path}`, handler)
  }

  session() {
    return {
      user: { id: 'user-one', name: 'Test administrator' },
      organizations: [first, second],
      active_organization_id: this.selected,
      permissions: this.selected === first.id ? [permission] : [],
      platform_permissions: [],
      csrf_token: 'session-csrf',
    }
  }

  bootstrap() {
    return {
      installation: this.installation,
      mode: 'standalone-admin',
      site_name: 'Keylo',
      modules: ['organization-management'],
      login_methods: ['password'],
      api_version: '1',
      csrf_token: 'bootstrap-csrf',
    }
  }

  async attach(page: Page, baseURL: string | undefined) {
    if (!baseURL) {
      throw new Error('缺少本机测试站点')
    }
    const origin = new URL(baseURL).origin
    // 在独立浏览器上下文中拦截请求，模拟请求不会到达运行中的服务。
    await page.context().route('**/*', async (route) => {
      const request = route.request()
      const url = new URL(request.url())
      if (url.origin !== origin) {
        this.unexpected.push('unexpected external request')
        await route.abort()
      } else if (url.pathname === '/api' || url.pathname.startsWith('/api/')) {
        await this.respond(route)
      } else if (['fetch', 'xhr', 'eventsource'].includes(request.resourceType())) {
        this.unexpected.push(`${request.method()} ${url.pathname}`)
        await route.abort()
      } else {
        await route.continue()
      }
    })
  }

  private async respond(route: Route) {
    const request = route.request()
    const path = new URL(request.url()).pathname
    const key = `${request.method()} ${path}`
    this.calls.push(key)
    if (!path.startsWith('/api/v1/')) {
      this.unexpected.push(key)
      await route.abort()
      return
    }
    if (request.method() !== 'GET' && !request.headers()['x-csrf-token']) {
      this.unexpected.push(`${key} missing CSRF`)
      await route.abort()
      return
    }
    const handler = this.handlers.get(key)
    const reply = handler ? handler(request) : this.defaultReply(key, request)
    // 未响应的请求用于验证客户端超时。客户端取消后浏览器会关闭请求。
    if (reply) {
      await route.fulfill(reply)
    }
  }

  protected defaultReply(key: string, request: Request): Reply {
    switch (key) {
      case 'GET /api/v1/bootstrap':
        return { status: 200, json: this.bootstrap() }
      case 'POST /api/v1/installation':
        this.installation = 'ready'
        return { status: 201, json: { organization_id: first.id, administrator_id: 'user-one' } }
      case 'GET /api/v1/session':
        return this.signedIn
          ? { status: 200, json: this.session() }
          : failure(401, 'unauthenticated')
      case 'POST /api/v1/session':
        this.signedIn = true
        return { status: 200, json: this.session() }
      case 'PUT /api/v1/session/organization': {
        const id = (request.postDataJSON() as { organization_id: string }).organization_id
        if (![first.id, second.id].includes(id)) {
          return failure(403, 'permission_denied')
        }
        this.selected = id
        return { status: 200, json: this.session() }
      }
      case 'DELETE /api/v1/session':
        this.signedIn = false
        return { status: 204, json: null }
      default:
        this.unexpected.push(key)
        return failure(404, 'not_found')
    }
  }
}
