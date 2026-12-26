import { m } from '@/paraglide/messages.js'
import {
  BookOpen,
  ClipboardList,
  Megaphone,
  Settings2,
  Shield,
  UsersRound,
  type LucideIcon,
} from 'lucide-react'

import { getBusinessAccess, type BusinessAccessRule } from './business-access'
import { type Bootstrap, type Session } from './contracts'
import { getOrganizationAccess } from './org-access-policy'

type ConsoleRoute = BusinessAccessRule & {
  title: () => string
  icon: LucideIcon
  resources: boolean
}

export const consoleRoutes = {
  '/organization/members': {
    scope: 'organization',
    permission: 'organization.members.read',
    title: m.keylo_members_page,
    icon: UsersRound,
    resources: false,
  },
  '/organization/roles': {
    scope: 'organization',
    permission: 'organization.roles.read',
    title: m.keylo_roles_page,
    icon: Shield,
    resources: false,
  },
  '/organization/audit': {
    scope: 'organization',
    permission: 'organization.audit.read',
    title: m.keylo_audit_page,
    icon: ClipboardList,
    resources: false,
  },
  '/organization/dictionaries': {
    scope: 'organization',
    permission: 'organization.dictionaries.read',
    title: m.keylo_dictionaries_page,
    icon: BookOpen,
    resources: true,
  },
  '/organization/parameters': {
    scope: 'organization',
    permission: 'organization.parameters.read',
    title: m.keylo_parameters_page,
    icon: Settings2,
    resources: true,
  },
  '/organization/announcements': {
    scope: 'organization',
    permission: 'organization.announcements.read',
    title: m.keylo_announcements_page,
    icon: Megaphone,
    resources: true,
  },
  '/platform/dictionaries': {
    scope: 'platform',
    permission: 'platform.dictionaries.read',
    title: m.keylo_dictionaries_page,
    icon: BookOpen,
    resources: true,
  },
  '/platform/parameters': {
    scope: 'platform',
    permission: 'platform.parameters.read',
    title: m.keylo_parameters_page,
    icon: Settings2,
    resources: true,
  },
  '/platform/announcements': {
    scope: 'platform',
    permission: 'platform.announcements.read',
    title: m.keylo_announcements_page,
    icon: Megaphone,
    resources: true,
  },
  '/platform/audit': {
    scope: 'platform',
    permission: 'platform.audit.read',
    title: m.keylo_platform_audit_page,
    icon: ClipboardList,
    resources: true,
  },
} as const satisfies Record<string, ConsoleRoute>

export type ConsolePath = keyof typeof consoleRoutes

export function isConsolePath(path: string): path is ConsolePath {
  return Object.hasOwn(consoleRoutes, path)
}

export function getConsoleAccess(
  bootstrap: Bootstrap | undefined,
  session: Session | undefined,
  path: ConsolePath,
) {
  const route = consoleRoutes[path]
  if (route.resources) {
    return getBusinessAccess(bootstrap, session, route)
  }
  return getOrganizationAccess(bootstrap, session, route.permission)
}
