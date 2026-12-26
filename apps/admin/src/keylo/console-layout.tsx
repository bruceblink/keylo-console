import { Logo } from '@/assets/logo'
import { LocaleSwitch } from '@/components/locale-switch'
import { SkipToMain } from '@/components/skip-to-main'
import { ThemeSwitch } from '@/components/theme-switch'
import { Button } from '@/components/ui/button'
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarRail,
  useSidebar,
} from '@/components/ui/sidebar'
import { TooltipProvider } from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'
import { m } from '@/paraglide/messages.js'
import {
  ChevronDown,
  ChevronRight,
  LayoutDashboard,
  Megaphone,
  PanelLeft,
  UserRound,
  UsersRound,
  X,
  type LucideIcon,
} from 'lucide-react'
import { useState, type ReactNode } from 'react'

import { resourcesEnabled } from './business-access'
import {
  consoleRoutes,
  getConsoleAccess,
  isConsolePath,
  type ConsoleGroup,
  type ConsolePath,
} from './console-routes'
import { PageLink, useLocation } from './navigation'
import { useKeylo } from './store'

const groups = [
  { id: 'organization', title: m.keylo_nav_organization },
  { id: 'system', title: m.nav_group_system },
  { id: 'approvals', title: m.nav_group_approvals },
  { id: 'security', title: m.nav_group_security },
  { id: 'platform', title: m.keylo_nav_platform },
] as const satisfies readonly { id: ConsoleGroup; title: () => string }[]

function NavigationLink({
  path,
  current,
  icon: Icon,
  label,
}: {
  path: string
  current: string
  icon: LucideIcon
  label: string
}) {
  const { setOpenMobile, isMobile, state } = useSidebar()
  const iconOnly = !isMobile && state === 'collapsed'
  const active = current === path
  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        isActive={active}
        tooltip={label}
        render={
          <PageLink
            href={path}
            aria-current={active ? 'page' : undefined}
            aria-label={label}
            onClick={() => setOpenMobile(false)}
          />
        }
      >
        <Icon aria-hidden="true" />
        <span className={cn('min-w-0 text-wrap', iconOnly && 'sr-only')}>{label}</span>
      </SidebarMenuButton>
    </SidebarMenuItem>
  )
}

function NavigationGroup({
  id,
  title,
  children,
}: {
  id: string
  title: string
  children: ReactNode
}) {
  const [expanded, setExpanded] = useState(true)
  const { isMobile, state } = useSidebar()
  const iconOnly = !isMobile && state === 'collapsed'
  const visible = iconOnly || expanded
  return (
    <SidebarGroup>
      {!iconOnly && (
        <button
          type="button"
          aria-label={m.nav_group_toggle_named({ title })}
          aria-expanded={expanded}
          aria-controls={`keylo-nav-${id}`}
          className="text-sidebar-foreground/70 hover:text-sidebar-foreground focus-visible:ring-sidebar-ring flex min-h-8 items-center justify-between gap-2 rounded-md px-2.5 text-start text-xs font-medium focus-visible:ring-2"
          onClick={() => setExpanded((value) => !value)}
        >
          <span className="min-w-0 wrap-anywhere">{title}</span>
          <ChevronDown
            aria-hidden="true"
            className={cn('size-3.5 shrink-0', !expanded && '-rotate-90 rtl:rotate-90')}
          />
        </button>
      )}
      <SidebarMenu id={`keylo-nav-${id}`} hidden={!visible} className={cn(!visible && 'hidden')}>
        {children}
      </SidebarMenu>
    </SidebarGroup>
  )
}

function ConsoleNavigation({ siteName, current }: { siteName: string; current: string }) {
  const { bootstrap, session, transitioning, logoutUncertain, organizationUncertain, deniedPaths } =
    useKeylo()
  const { isMobile, state, setOpenMobile } = useSidebar()
  const iconOnly = !isMobile && state === 'collapsed'
  const safe = !transitioning && !logoutUncertain && !organizationUncertain
  const links = (Object.keys(consoleRoutes) as ConsolePath[]).filter(
    (path) =>
      safe &&
      !deniedPaths.includes(path) &&
      getConsoleAccess(bootstrap, session, path) === 'allowed',
  )

  return (
    <Sidebar variant="inset" collapsible="icon">
      <SidebarHeader className="min-h-14 justify-center">
        <div className="flex min-w-0 items-center gap-2 px-1.5">
          <Logo className="size-8 shrink-0" />
          {!iconOnly && (
            <span className="min-w-0 flex-1 text-sm font-semibold tracking-tight wrap-anywhere">
              {siteName}
            </span>
          )}
          {isMobile && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={m.keylo_close_menu()}
              onClick={() => setOpenMobile(false)}
            >
              <X aria-hidden="true" />
            </Button>
          )}
        </div>
      </SidebarHeader>
      <SidebarContent className="group-data-[collapsible=icon]:overflow-y-auto">
        <nav id="keylo-console-navigation" aria-label={m.keylo_navigation()}>
          <NavigationGroup id="workspace" title={m.keylo_nav_workspace()}>
            <NavigationLink
              path="/setup/admin"
              current={current}
              icon={LayoutDashboard}
              label={m.keylo_admin()}
            />
            {resourcesEnabled(bootstrap) && safe && !deniedPaths.includes('/announcements') && (
              <NavigationLink
                path="/announcements"
                current={current}
                icon={Megaphone}
                label={m.keylo_published_page()}
              />
            )}
          </NavigationGroup>
          {groups.map(({ id, title }) => {
            const paths = links.filter((path) => consoleRoutes[path].group === id)
            if (!paths.length) {
              return null
            }
            return (
              <NavigationGroup key={id} id={id} title={title()}>
                {paths.map((path) => (
                  <NavigationLink
                    key={path}
                    path={path}
                    current={current}
                    icon={consoleRoutes[path].icon}
                    label={consoleRoutes[path].title()}
                  />
                ))}
              </NavigationGroup>
            )
          })}
          <SidebarGroup>
            <SidebarMenu>
              <NavigationLink
                path="/setup/account"
                current={current}
                icon={UserRound}
                label={m.keylo_account()}
              />
            </SidebarMenu>
          </SidebarGroup>
        </nav>
      </SidebarContent>
      <SidebarRail />
    </Sidebar>
  )
}

function HeaderBreadcrumb({ current }: { current: string }) {
  const route = isConsolePath(current) ? consoleRoutes[current] : undefined
  const group = groups.find(({ id }) => id === route?.group)?.title()
  const title =
    route?.title() ??
    (current === '/setup/account'
      ? m.keylo_account()
      : current === '/announcements'
        ? m.keylo_published_page()
        : m.keylo_admin())
  return (
    <nav aria-label={m.ui_breadcrumb()} className="min-w-0">
      <ol className="text-muted-foreground flex flex-wrap items-center gap-1.5 text-sm">
        <li>{group ?? m.keylo_nav_workspace()}</li>
        <li className="text-foreground flex min-w-0 items-center gap-1.5 font-medium">
          <ChevronRight
            aria-hidden="true"
            className="text-muted-foreground size-3.5 shrink-0 rtl:rotate-180"
          />
          <span aria-current="page" className="min-w-0 wrap-anywhere">
            {title}
          </span>
        </li>
      </ol>
    </nav>
  )
}

function ConsoleHeader({ current }: { current: string }) {
  const { session, transitioning, logoutUncertain, organizationUncertain } = useKeylo()
  const { isMobile, openMobile, open, toggleSidebar } = useSidebar()
  const expanded = isMobile ? openMobile : open
  const active = session?.organizations.find((org) => org.id === session.active_organization_id)
  return (
    <header className="border-header-border bg-header text-header-foreground sticky top-0 z-30 flex min-h-14 flex-wrap items-center justify-between gap-x-3 gap-y-1.5 border-b px-3 py-2 sm:px-4">
      <div className="flex min-w-0 flex-1 items-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="icon-sm"
          aria-label={expanded ? m.keylo_close_menu() : m.keylo_menu()}
          aria-expanded={expanded}
          aria-controls="keylo-console-navigation"
          onClick={toggleSidebar}
        >
          <PanelLeft aria-hidden="true" />
        </Button>
        <HeaderBreadcrumb current={current} />
      </div>
      <div className="flex min-w-0 flex-wrap items-center gap-1.5">
        <div className="text-muted-foreground flex min-w-0 items-center gap-1.5 text-xs">
          <UsersRound aria-hidden="true" className="size-4 shrink-0" />
          <span className="min-w-0 wrap-anywhere">
            {transitioning
              ? m.keylo_session_transition()
              : logoutUncertain || organizationUncertain
                ? m.keylo_session_unknown()
                : (active?.name ?? m.keylo_choose_org())}
          </span>
        </div>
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
  )
}

export function ConsoleLayout({ children }: { children: ReactNode }) {
  const { bootstrap, logoutUncertain, organizationUncertain } = useKeylo()
  const current = useLocation().split('?')[0]
  const siteName =
    !bootstrap || bootstrap.site_name === 'Keylo' ? 'Keylo Console' : bootstrap.site_name
  return (
    <TooltipProvider>
      <SidebarProvider className="bg-sidebar text-foreground">
        <SkipToMain />
        <ConsoleNavigation siteName={siteName} current={current} />
        <div className="bg-background flex min-w-0 flex-1 flex-col md:m-2 md:ms-0 md:rounded-xl md:border">
          <ConsoleHeader current={current} />
          <main id="content" tabIndex={-1} className="min-w-0 flex-1 px-3 py-4 outline-none sm:p-4">
            <div className="grid w-full min-w-0 gap-5">
              {(logoutUncertain || organizationUncertain) && (
                <p role="status" className="border-border bg-muted rounded-lg border p-3 text-sm">
                  {logoutUncertain ? m.keylo_logout_unknown() : m.keylo_session_unknown()}
                </p>
              )}
              {children}
            </div>
          </main>
        </div>
      </SidebarProvider>
    </TooltipProvider>
  )
}
