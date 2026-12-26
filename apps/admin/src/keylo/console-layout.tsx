import { Logo } from '@/assets/logo'
import { LocaleSwitch } from '@/components/locale-switch'
import { ThemeSwitch } from '@/components/theme-switch'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { m } from '@/paraglide/messages.js'
import {
  Megaphone,
  LayoutDashboard,
  Menu,
  UserRound,
  UsersRound,
  type LucideIcon,
} from 'lucide-react'
import { useState, type ReactNode } from 'react'

import { resourcesEnabled } from './business-access'
import { consoleRoutes, getConsoleAccess, type ConsolePath } from './console-routes'
import { PageLink, useLocation } from './navigation'
import { useKeylo } from './store'

function NavigationLink({
  path,
  current,
  icon: Icon,
  label,
  close,
}: {
  path: string
  current: string
  icon: LucideIcon
  label: string
  close: () => void
}) {
  const active = current === path
  return (
    <PageLink
      href={path}
      aria-current={active ? 'page' : undefined}
      onClick={close}
      className={cn(
        'text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground flex min-w-0 items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors',
        active && 'bg-sidebar-accent text-sidebar-accent-foreground',
      )}
    >
      <Icon aria-hidden="true" className="size-4 shrink-0" />
      <span className="min-w-0 wrap-anywhere">{label}</span>
    </PageLink>
  )
}

function ConsoleNavigation({ siteName }: { siteName: string }) {
  const { bootstrap, session, transitioning, logoutUncertain, organizationUncertain, deniedPaths } =
    useKeylo()
  const current = useLocation().split('?')[0]
  const [expanded, setExpanded] = useState(false)
  const close = () => setExpanded(false)
  const links = (Object.keys(consoleRoutes) as ConsolePath[]).filter(
    (path) =>
      !transitioning &&
      !logoutUncertain &&
      !organizationUncertain &&
      !deniedPaths.includes(path) &&
      getConsoleAccess(bootstrap, session, path) === 'allowed',
  )
  const organizationLinks = links.filter((path) => consoleRoutes[path].scope === 'organization')
  const platformLinks = links.filter((path) => consoleRoutes[path].scope === 'platform')
  return (
    <aside className="border-sidebar-border bg-sidebar text-sidebar-foreground border-b md:min-h-svh md:border-e md:border-b-0">
      <div className="border-sidebar-border flex min-h-16 items-center gap-3 border-b px-4">
        <Logo className="size-9" />
        <span className="min-w-0 flex-1 text-base font-semibold tracking-tight wrap-anywhere">
          {siteName}
        </span>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="md:hidden"
          aria-label={expanded ? m.keylo_close_menu() : m.keylo_menu()}
          aria-expanded={expanded}
          aria-controls="keylo-console-navigation"
          onClick={() => setExpanded(!expanded)}
        >
          <Menu aria-hidden="true" />
        </Button>
      </div>
      <nav
        id="keylo-console-navigation"
        aria-label={m.keylo_navigation()}
        className={cn('gap-5 px-3 py-5 md:grid', expanded ? 'grid' : 'hidden')}
      >
        <div className="grid gap-1">
          <p className="text-sidebar-foreground/60 px-3 pb-1 text-xs font-medium">
            {m.keylo_nav_workspace()}
          </p>
          <NavigationLink
            path="/setup/admin"
            current={current}
            icon={LayoutDashboard}
            label={m.keylo_admin()}
            close={close}
          />
          {resourcesEnabled(bootstrap) &&
            !transitioning &&
            !logoutUncertain &&
            !organizationUncertain &&
            !deniedPaths.includes('/announcements') && (
              <NavigationLink
                path="/announcements"
                current={current}
                icon={Megaphone}
                label={m.keylo_published_page()}
                close={close}
              />
            )}
        </div>
        {organizationLinks.length > 0 && (
          <div className="grid gap-1">
            <p className="text-sidebar-foreground/60 px-3 pb-1 text-xs font-medium">
              {m.keylo_nav_organization()}
            </p>
            {organizationLinks.map((path) => (
              <NavigationLink
                key={path}
                path={path}
                current={current}
                icon={consoleRoutes[path].icon}
                label={consoleRoutes[path].title()}
                close={close}
              />
            ))}
          </div>
        )}
        {platformLinks.length > 0 && (
          <div className="grid gap-1">
            <p className="text-sidebar-foreground/60 px-3 pb-1 text-xs font-medium">
              {m.keylo_nav_platform()}
            </p>
            {platformLinks.map((path) => (
              <NavigationLink
                key={path}
                path={path}
                current={current}
                icon={consoleRoutes[path].icon}
                label={consoleRoutes[path].title()}
                close={close}
              />
            ))}
          </div>
        )}
        <div className="grid gap-1">
          <NavigationLink
            path="/setup/account"
            current={current}
            icon={UserRound}
            label={m.keylo_account()}
            close={close}
          />
        </div>
      </nav>
    </aside>
  )
}

export function ConsoleLayout({ children }: { children: ReactNode }) {
  const { bootstrap, session, transitioning, logoutUncertain, organizationUncertain } = useKeylo()
  const siteName =
    !bootstrap || bootstrap.site_name === 'Keylo' ? 'Keylo Console' : bootstrap.site_name
  const active = session?.organizations.find((org) => org.id === session.active_organization_id)
  return (
    <div className="bg-background text-foreground min-h-svh md:grid md:grid-cols-[15.5rem_minmax(0,1fr)]">
      <ConsoleNavigation siteName={siteName} />
      <div className="min-w-0">
        <header className="border-border bg-background flex min-h-16 flex-wrap items-center justify-between gap-2 border-b px-4 py-2 sm:px-6">
          <div className="text-muted-foreground flex min-w-0 items-center gap-2 text-sm">
            <UsersRound aria-hidden="true" className="size-4 shrink-0" />
            <span className="min-w-0 wrap-anywhere">
              {transitioning
                ? m.keylo_session_transition()
                : logoutUncertain || organizationUncertain
                  ? m.keylo_session_unknown()
                  : (active?.name ?? m.keylo_choose_org())}
            </span>
          </div>
          <div className="flex min-w-0 items-center gap-1">
            <ThemeSwitch />
            <LocaleSwitch />
            {session && (
              <PageLink
                href="/setup/account"
                title={m.keylo_account()}
                className="hover:bg-muted flex min-w-0 items-center gap-2 rounded-lg px-2 py-1.5 text-sm font-medium"
              >
                <UserRound aria-hidden="true" className="size-4 shrink-0" />
                <span className="min-w-0 wrap-anywhere">{session.user.name}</span>
              </PageLink>
            )}
          </div>
        </header>
        <main className="min-w-0 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          <div className="mx-auto grid w-full max-w-7xl gap-6">
            {(logoutUncertain || organizationUncertain) && (
              <p role="status" className="border-border bg-muted rounded-lg border p-3 text-sm">
                {logoutUncertain ? m.keylo_logout_unknown() : m.keylo_session_unknown()}
              </p>
            )}
            {children}
          </div>
        </main>
      </div>
    </div>
  )
}
