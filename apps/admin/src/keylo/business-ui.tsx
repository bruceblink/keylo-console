import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { m } from '@/paraglide/messages.js'
import { useQuery } from '@tanstack/react-query'
import { useState, type ReactNode } from 'react'

import { getBusinessAccess, type BusinessScope } from './business-access'
import { type BusinessResource, businessKey } from './business-write'
import { type OrganizationPermission, type PlatformPermission } from './contracts'
import { ErrorNotice } from './feedback'
import { useOrgAccess } from './org-access'
import { PageHeader, Pagination } from './org-ui'
import { useKeylo } from './store'
import { usePageTitle } from './title'

type Action = 'read' | 'write' | 'publish'
type PageData<T> = {
  items: T[]
  pagination: { page: number; page_size: number; total: number; total_pages: number }
}

export function useBusinessAccess(scope: BusinessScope, resource: BusinessResource) {
  const { bootstrap, session, transitioning, logoutUncertain, organizationUncertain } = useKeylo()
  function can(action: Action) {
    if (transitioning || logoutUncertain || organizationUncertain) {
      return false
    }
    if (scope.type === 'organization') {
      if (scope.organizationId !== session?.active_organization_id) {
        return false
      }
      return (
        getBusinessAccess(bootstrap, session, {
          scope: 'organization',
          permission: `organization.${resource}.${action}` as OrganizationPermission,
        }) === 'allowed'
      )
    }
    return (
      getBusinessAccess(bootstrap, session, {
        scope: 'platform',
        permission: `platform.${resource}.${action}` as PlatformPermission,
      }) === 'allowed'
    )
  }
  return { can }
}

/** 查询键包含范围和会话版本。离开范围后旧数据不会进入新页面。 */
export function useBusinessList<T>(
  scope: BusinessScope,
  resource: BusinessResource,
  read: (page: number, signal: AbortSignal) => Promise<PageData<T>>,
) {
  const [page, setPage] = useState(1)
  const version = useKeylo((state) => state.scopeVersion)
  const { handleError } = useOrgAccess()
  const query = useQuery({
    queryKey: [...businessKey(scope, resource), version, 'list', page],
    queryFn: async ({ signal }) => {
      try {
        return await read(page, signal)
      } catch (error) {
        if (!signal.aborted) {
          await handleError(error)
        }
        throw error
      }
    },
  })
  return { query, page, setPage }
}

export function useBusinessDetail<T>(
  scope: BusinessScope,
  resource: BusinessResource,
  id: string | undefined,
  read: (id: string, signal: AbortSignal) => Promise<T>,
) {
  const version = useKeylo((state) => state.scopeVersion)
  const { handleError } = useOrgAccess()
  return useQuery({
    queryKey: [...businessKey(scope, resource), version, 'detail', id],
    enabled: Boolean(id),
    queryFn: async ({ signal }) => {
      if (!id) {
        throw new Error('缺少记录标识')
      }
      try {
        return await read(id, signal)
      } catch (error) {
        if (!signal.aborted) {
          await handleError(error)
        }
        throw error
      }
    },
  })
}

export function BusinessPage({
  title,
  description,
  actions,
  children,
}: {
  title: string
  description: string
  actions?: ReactNode
  children: ReactNode
}) {
  usePageTitle(title)
  return (
    <div className="grid min-w-0 gap-5">
      <PageHeader title={title} description={description} actions={actions} />
      {children}
    </div>
  )
}

export function BusinessTable<T>({
  list,
  columns,
  actions,
}: {
  list: ReturnType<typeof useBusinessList<T>>
  columns: { title: string; render: (item: T) => ReactNode }[]
  actions: (item: T) => ReactNode
}) {
  const { query, setPage } = list
  if (query.isPending) {
    return <p role="status">{m.keylo_loading()}</p>
  }
  if (query.isError) {
    return (
      <div className="grid gap-3">
        <ErrorNotice error={query.error} />
        <Button variant="outline" onClick={() => void query.refetch()}>
          {m.keylo_retry()}
        </Button>
      </div>
    )
  }
  const { items, pagination } = query.data
  return (
    <section className="bg-card grid min-w-0 gap-3 rounded-xl border p-3 sm:p-4">
      {items.length === 0 ? (
        <p>{m.business_empty()}</p>
      ) : (
        <div
          className="min-w-0 overflow-x-auto"
          tabIndex={0}
          role="region"
          aria-label={m.business_details()}
        >
          <table className="w-full text-left text-sm">
            <thead>
              <tr>
                {columns.map((column) => (
                  <th key={column.title} scope="col" className="p-3">
                    {column.title}
                  </th>
                ))}
                <th scope="col" className="p-3">
                  {m.business_details()}
                </th>
              </tr>
            </thead>
            <tbody>
              {items.map((item, index) => (
                <tr key={index} className="border-border border-t">
                  {columns.map((column) => (
                    <td key={column.title} className="p-3 wrap-anywhere">
                      {column.render(item)}
                    </td>
                  ))}
                  <td className="p-3">{actions(item)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pagination pagination={pagination} onPageChange={setPage} disabled={query.isFetching} />
    </section>
  )
}

export function BusinessDialog({
  open,
  onClose,
  title,
  children,
}: {
  open: boolean
  onClose: () => void
  title: string
  children: ReactNode
}) {
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          onClose()
        }
      }}
    >
      <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-2xl" initialFocus={false}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{m.business_details()}</DialogDescription>
        </DialogHeader>
        {children}
      </DialogContent>
    </Dialog>
  )
}

export function BusinessField({
  id,
  label,
  children,
}: {
  id: string
  label: string
  children: ReactNode
}) {
  return (
    <div className="grid min-w-0 gap-1.5">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      {children}
    </div>
  )
}
