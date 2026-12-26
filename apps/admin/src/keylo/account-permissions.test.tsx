import { m } from '@/paraglide/messages.js'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'

import { AccountPermissions } from './account'
import { type Session } from './contracts'

const platformSession: Session = {
  user: { id: 'user', name: 'Example' },
  organizations: [],
  permissions: [],
  platform_permissions: ['platform.parameters.read'],
  csrf_token: 'test',
}

it('无组织的平台账号单独显示平台权限', () => {
  const html = renderToStaticMarkup(<AccountPermissions session={platformSession} locked={false} />)
  expect(html).toContain(m.keylo_platform_permissions())
  expect(html).toContain(m.keylo_perm_parameters_read())
  expect(html).toContain(m.keylo_no_permissions())
})

it('同时显示组织和平台权限，并在会话锁定时隐藏权限', () => {
  const session: Session = {
    ...platformSession,
    organizations: [{ id: 'org', name: 'Organization' }],
    active_organization_id: 'org',
    permissions: ['organization.members.read'],
  }
  const html = renderToStaticMarkup(<AccountPermissions session={session} locked={false} />)
  expect(html).toContain(m.keylo_perm_members())
  expect(html).toContain(m.keylo_perm_parameters_read())
  const locked = renderToStaticMarkup(<AccountPermissions session={session} locked />)
  expect(locked).not.toContain(m.keylo_perm_members())
  expect(locked).not.toContain(m.keylo_perm_parameters_read())
})
