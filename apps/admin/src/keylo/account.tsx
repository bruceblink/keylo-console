import { Logo } from '@/assets/logo'
import { LocaleSwitch } from '@/components/locale-switch'
import { ThemeSwitch } from '@/components/theme-switch'
import { Button } from '@/components/ui/button'
import { m } from '@/paraglide/messages.js'
import { Menu } from 'lucide-react'
import { useState } from 'react'

import { KeyloError, keyloClient } from './client'
import { type Session } from './contracts'
import { ErrorNotice, useFeedback, useFieldFocus } from './feedback'
import { navigate, PageLink, signInPath } from './navigation'
import { cancelStepUp } from './step-up'
import { useKeylo } from './store'
import { usePageTitle } from './title'

const permissionLabels: Partial<Record<string, () => string>> = {
  'organization.invitations.create': m.keylo_perm_invite,
  'organization.members.read': m.keylo_perm_members,
  'organization.roles.read': m.keylo_perm_roles,
  'organization.members.roles.read': m.keylo_perm_read_roles,
  'organization.members.roles.write': m.keylo_perm_write_roles,
  'organization.audit.read': m.keylo_perm_audit,
}

function useAccountActions() {
  const { session, bootstrap, setSession, reload, logoutUncertain, setLogoutUncertain } = useKeylo()
  const feedback = useFeedback()
  const focusField = useFieldFocus()
  const [selected, setSelected] = useState(session?.active_organization_id ?? '')
  const [notice, setNotice] = useState('')

  async function expired() {
    const target = signInPath(window.location.pathname)
    cancelStepUp()
    setSession(undefined)
    keyloClient.clear()
    await reload()
    navigate(target, true)
  }
  async function authenticated(action: () => Promise<void>) {
    setNotice('')
    await feedback.run(async () => {
      try {
        await action()
      } catch (error) {
        if (error instanceof KeyloError && error.status === 401) {
          await expired()
        }
        throw error
      }
    })
  }
  function switchOrg() {
    void authenticated(async () => {
      try {
        const next = await keyloClient.selectOrganization(selected)
        cancelStepUp()
        setSession(next)
        setNotice(m.keylo_org_switched())
        focusField('organization')
      } catch (error) {
        setSelected(session?.active_organization_id ?? '')
        focusField('organization')
        throw error
      }
    })
  }
  function refresh() {
    void authenticated(async () => {
      const next = await keyloClient.session()
      setSession(next)
      setSelected(next.active_organization_id ?? '')
      setLogoutUncertain(false)
      setNotice(m.keylo_session_refreshed())
    })
  }
  function logout() {
    void authenticated(async () => {
      try {
        await keyloClient.logout()
      } catch (error) {
        if (!(error instanceof KeyloError) || (error.status > 0 && error.status < 500)) {
          throw error
        }
        // 退出可能已经执行。先读取会话，确认状态后再允许用户决定下一步。
        try {
          const current = await keyloClient.session()
          setSession(current)
          setSelected(current.active_organization_id ?? '')
        } catch (checkError) {
          if (checkError instanceof KeyloError && checkError.status === 401) {
            keyloClient.clear()
            cancelStepUp()
            setSession(undefined)
            await reload()
            navigate('/sign-in', true)
            return
          }
          setLogoutUncertain(true)
          throw new KeyloError(0, { code: 'logout_unknown', message: '', request_id: '' })
        }
        throw new KeyloError(0, { code: 'logout_active', message: '', request_id: '' })
      }
      cancelStepUp()
      setSession(undefined)
      await reload()
      navigate('/sign-in', true)
    })
  }

  return {
    session,
    bootstrap,
    selected,
    setSelected,
    feedback,
    notice,
    logoutUncertain,
    switchOrg,
    refresh,
    logout,
  }
}

function AccountNavigation({ account, siteName }: { account: boolean; siteName?: string }) {
  const [menu, setMenu] = useState(false)
  return (
    <aside className="border-sidebar-border bg-sidebar text-sidebar-foreground border-b p-4 md:min-h-svh md:border-e md:border-b-0">
      <div className="flex items-center gap-3">
        <Logo className="size-10" />
        <span className="min-w-0 flex-1 font-semibold wrap-anywhere">
          {siteName === 'Keylo' ? 'Keylo Console' : (siteName ?? 'Keylo Console')}
        </span>
        <Button
          variant="ghost"
          size="icon"
          className="md:hidden"
          aria-label={m.keylo_menu()}
          aria-expanded={menu}
          onClick={() => setMenu(!menu)}
        >
          <Menu />
        </Button>
      </div>
      <nav
        aria-label={m.keylo_navigation()}
        className={`${menu ? 'grid' : 'hidden'} mt-5 gap-2 md:grid`}
      >
        <PageLink
          href="/setup/admin"
          aria-current={!account ? 'page' : undefined}
          onClick={() => setMenu(false)}
          className="hover:bg-sidebar-accent aria-[current=page]:bg-sidebar-accent rounded-lg px-3 py-2"
        >
          {m.keylo_admin()}
        </PageLink>
        <PageLink
          href="/setup/account"
          aria-current={account ? 'page' : undefined}
          onClick={() => setMenu(false)}
          className="hover:bg-sidebar-accent aria-[current=page]:bg-sidebar-accent rounded-lg px-3 py-2"
        >
          {m.keylo_account()}
        </PageLink>
      </nav>
    </aside>
  )
}

function AccountDetails({
  account,
  model,
}: {
  account: boolean
  model: ReturnType<typeof useAccountActions> & { session: Session }
}) {
  usePageTitle(account ? m.keylo_account() : m.keylo_admin())
  const {
    session,
    selected,
    setSelected,
    feedback,
    notice,
    logoutUncertain,
    switchOrg,
    refresh,
    logout,
  } = model
  const active = session.organizations.find((org) => org.id === session.active_organization_id)
  return (
    <main className="min-w-0 p-4 wrap-anywhere sm:p-8">
      <div className="mx-auto grid max-w-4xl gap-6">
        <div className="flex justify-end">
          <ThemeSwitch />
          <LocaleSwitch />
        </div>
        <header className="grid gap-2">
          <h1 className="text-3xl font-semibold tracking-tight focus:outline-none">
            {account ? m.keylo_account() : m.keylo_admin()}
          </h1>
          <p className="text-muted-foreground">
            {account ? m.keylo_account_intro() : m.keylo_admin_intro()}
          </p>
        </header>
        <ErrorNotice error={feedback.error} seconds={feedback.seconds} />
        {notice && (
          <p role="status" className="text-muted-foreground text-sm">
            {notice}
          </p>
        )}
        <section className="bg-card text-card-foreground grid gap-4 rounded-xl border p-5">
          <h2 className="font-semibold">{m.keylo_subject()}</h2>
          <p className="min-w-0 wrap-anywhere">{session.user.name}</p>
          <form
            method="post"
            className="grid gap-3"
            onSubmit={(event) => {
              event.preventDefault()
              switchOrg()
            }}
          >
            <label htmlFor="keylo-organization" className="text-sm font-medium">
              {m.keylo_current_org()}
            </label>
            <select
              id="keylo-organization"
              name="organization_id"
              className="border-input bg-background h-11 w-full min-w-0 rounded-lg border px-3"
              value={selected}
              onChange={(event) => setSelected(event.target.value)}
              disabled={feedback.busy || logoutUncertain}
            >
              <option value="">{m.keylo_choose_org()}</option>
              {session.organizations.map((org) => (
                <option key={org.id} value={org.id}>
                  {org.name}
                </option>
              ))}
            </select>
            {!active && <p className="text-muted-foreground text-sm">{m.keylo_no_org()}</p>}
            <Button
              type="submit"
              variant="outline"
              className="justify-self-start"
              disabled={
                feedback.busy ||
                logoutUncertain ||
                Boolean(feedback.seconds) ||
                !selected ||
                selected === session.active_organization_id
              }
            >
              {m.keylo_switch_org()}
            </Button>
          </form>
        </section>
        <section className="bg-card text-card-foreground grid gap-3 rounded-xl border p-5">
          <h2 className="font-semibold">{m.keylo_permissions()}</h2>
          {active && session.permissions.length ? (
            <ul className="grid list-disc gap-1 ps-5 text-sm">
              {session.permissions.map((permission) => (
                <li key={permission}>{permissionLabels[permission]?.() ?? permission}</li>
              ))}
            </ul>
          ) : (
            <p className="text-muted-foreground text-sm">{m.keylo_no_permissions()}</p>
          )}
        </section>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            disabled={feedback.busy || Boolean(feedback.seconds)}
            onClick={refresh}
          >
            {m.keylo_refresh()}
          </Button>
          <Button
            variant="destructive"
            disabled={feedback.busy || Boolean(feedback.seconds) || logoutUncertain}
            onClick={logout}
          >
            {m.keylo_logout()}
          </Button>
        </div>
      </div>
    </main>
  )
}

export function AccountArea({ account }: { account: boolean }) {
  const model = useAccountActions()
  if (!model.session) {
    return null
  }
  return (
    <div className="bg-background text-foreground min-h-svh md:grid md:grid-cols-[16rem_1fr]">
      <AccountNavigation account={account} siteName={model.bootstrap?.site_name} />
      <AccountDetails account={account} model={{ ...model, session: model.session }} />
    </div>
  )
}
