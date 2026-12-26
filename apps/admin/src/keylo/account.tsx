import { Button } from '@/components/ui/button'
import { m } from '@/paraglide/messages.js'
import { useState } from 'react'

import { ConsoleLayout } from './console-layout'
import { type PlatformPermission, type Session } from './contracts'
import { ErrorNotice, useFeedback, useFieldFocus } from './feedback'
import { PageHeader, permissionLabel } from './org-ui'
import { logoutSession, refreshSession, selectOrganization } from './session-actions'
import { useKeylo } from './store'
import { usePageTitle } from './title'
import { WorkbenchPanel } from './workbench'

function platformPermissionLabel(permission: PlatformPermission) {
  const labels: Record<PlatformPermission, () => string> = {
    'platform.announcements.read': m.keylo_perm_announcements_read,
    'platform.announcements.write': m.keylo_perm_announcements_write,
    'platform.announcements.publish': m.keylo_perm_announcements_publish,
    'platform.audit.read': m.keylo_perm_platform_audit_read,
    'platform.dictionaries.read': m.keylo_perm_dictionaries_read,
    'platform.dictionaries.write': m.keylo_perm_dictionaries_write,
    'platform.parameters.read': m.keylo_perm_parameters_read,
    'platform.parameters.write': m.keylo_perm_parameters_write,
  }
  return labels[permission]()
}

export function AccountPermissions({ session, locked }: { session: Session; locked: boolean }) {
  const active = session.organizations.some((org) => org.id === session.active_organization_id)
  return (
    <>
      <section className="bg-card text-card-foreground grid gap-3 rounded-xl border p-5">
        <h2 className="font-semibold">{m.keylo_permissions()}</h2>
        {!locked && active && session.permissions.length ? (
          <ul className="grid list-disc gap-1 ps-5 text-sm">
            {session.permissions.map((permission) => (
              <li key={permission}>{permissionLabel(permission)}</li>
            ))}
          </ul>
        ) : (
          <p className="text-muted-foreground text-sm">{m.keylo_no_permissions()}</p>
        )}
      </section>
      {!locked && session.platform_permissions.length > 0 && (
        <section className="bg-card text-card-foreground grid gap-3 rounded-xl border p-5">
          <h2 className="font-semibold">{m.keylo_platform_permissions()}</h2>
          <ul className="grid list-disc gap-1 ps-5 text-sm">
            {session.platform_permissions.map((permission) => (
              <li key={permission}>{platformPermissionLabel(permission)}</li>
            ))}
          </ul>
        </section>
      )}
    </>
  )
}

function AccountOrganization({
  session,
  selected,
  setSelected,
  disabled,
  submit,
}: {
  session: Session
  selected: string
  setSelected: (value: string) => void
  disabled: boolean
  submit: () => void
}) {
  const active = session.organizations.some((org) => org.id === session.active_organization_id)
  return (
    <section className="bg-card text-card-foreground grid gap-4 rounded-xl border p-5">
      <h2 className="font-semibold">{m.keylo_subject()}</h2>
      <p className="min-w-0 wrap-anywhere">{session.user.name}</p>
      <form
        method="post"
        className="grid gap-3"
        onSubmit={(event) => {
          event.preventDefault()
          submit()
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
          disabled={disabled}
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
          disabled={disabled || !selected || selected === session.active_organization_id}
        >
          {m.keylo_switch_org()}
        </Button>
      </form>
    </section>
  )
}

function AccountContent({ account }: { account: boolean }) {
  const { session, logoutUncertain, organizationUncertain, transitioning } = useKeylo()
  const [selected, setSelected] = useState(session?.active_organization_id ?? '')
  const [notice, setNotice] = useState('')
  const feedback = useFeedback()
  const focusField = useFieldFocus()
  const title = account ? m.keylo_account() : m.keylo_admin()
  usePageTitle(title)

  if (!session) {
    return null
  }
  const locked = transitioning || logoutUncertain || organizationUncertain

  function switchOrg() {
    setNotice('')
    void feedback.run(async () => {
      try {
        await selectOrganization(selected)
        setNotice(m.keylo_org_switched())
      } catch (error) {
        setSelected(useKeylo.getState().session?.active_organization_id ?? '')
        throw error
      } finally {
        focusField('organization')
      }
    })
  }

  function refresh() {
    setNotice('')
    void feedback.run(async () => {
      await refreshSession()
      setSelected(useKeylo.getState().session?.active_organization_id ?? '')
      setNotice(m.keylo_session_refreshed())
    })
  }

  function logout() {
    setNotice('')
    void feedback.run(logoutSession)
  }

  return (
    <>
      <PageHeader
        title={title}
        description={account ? m.keylo_account_intro() : m.keylo_admin_intro()}
      />
      <ErrorNotice error={feedback.error} seconds={feedback.seconds} />
      {notice && (
        <p role="status" className="text-muted-foreground text-sm">
          {notice}
        </p>
      )}
      {!account && <WorkbenchPanel />}
      {transitioning ? (
        <p role="status">{m.keylo_session_transition()}</p>
      ) : (
        <AccountOrganization
          session={session}
          selected={selected}
          setSelected={setSelected}
          disabled={feedback.busy || locked || Boolean(feedback.seconds)}
          submit={switchOrg}
        />
      )}
      <AccountPermissions session={session} locked={locked} />
      <div className="flex flex-wrap gap-2">
        <Button
          variant="outline"
          disabled={feedback.busy || transitioning || Boolean(feedback.seconds)}
          onClick={refresh}
        >
          {m.keylo_refresh()}
        </Button>
        <Button
          variant="destructive"
          disabled={feedback.busy || locked || Boolean(feedback.seconds)}
          onClick={logout}
        >
          {m.keylo_logout()}
        </Button>
      </div>
    </>
  )
}

export function AccountArea({ account }: { account: boolean }) {
  return (
    <ConsoleLayout>
      <AccountContent account={account} />
    </ConsoleLayout>
  )
}
