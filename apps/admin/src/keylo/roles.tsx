import { Button } from '@/components/ui/button'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { m } from '@/paraglide/messages.js'
import { useQuery } from '@tanstack/react-query'
import { RefreshCw } from 'lucide-react'
import { useState } from 'react'

import { keyloClient } from './client'
import { ErrorNotice, useRetrySeconds } from './feedback'
import { organizationKey, readOrganization } from './member-queries'
import { useOrgAccess } from './org-access'
import { PageHeader, Pagination, roleLabel } from './org-ui'
import { RolePermissions, RoleRestriction } from './role-display'
import { usePageTitle } from './title'

export function RolesPage({ organizationId }: { organizationId: string }) {
  usePageTitle(m.keylo_roles_page())
  const [page, setPage] = useState(1)
  const { can, handleError } = useOrgAccess()
  const query = useQuery({
    queryKey: [...organizationKey(organizationId), 'roles', 'page', page],
    queryFn: ({ signal }) =>
      readOrganization(
        () => keyloClient.listOrganizationRoles(organizationId, { page, page_size: 20 }, signal),
        handleError,
      ),
    enabled: can('organization.roles.read'),
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  })
  const seconds = useRetrySeconds(query.error, query.errorUpdatedAt)
  return (
    <div className="grid min-w-0 gap-6">
      <PageHeader
        title={m.keylo_roles_page()}
        description={m.keylo_roles_description()}
        actions={
          <Button
            variant="outline"
            disabled={query.isFetching || Boolean(seconds)}
            onClick={() => void query.refetch()}
          >
            <RefreshCw aria-hidden="true" />
            {m.keylo_data_refresh()}
          </Button>
        }
      />
      {query.isPending && <p role="status">{m.keylo_loading()}</p>}
      {query.error && (
        <div className="grid justify-items-start gap-3">
          <ErrorNotice error={query.error} seconds={seconds} />
          <Button
            variant="outline"
            disabled={Boolean(seconds)}
            onClick={() => void query.refetch()}
          >
            {m.keylo_retry()}
          </Button>
        </div>
      )}
      {query.data &&
        (query.data.items.length ? (
          <>
            <div className="overflow-hidden rounded-xl border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{m.keylo_role_name()}</TableHead>
                    <TableHead>{m.keylo_role_permissions()}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {query.data.items.map((role) => (
                    <TableRow key={role.id}>
                      <TableCell className="font-medium wrap-anywhere whitespace-normal">
                        {roleLabel(role.name)}
                        <RoleRestriction role={role} />
                      </TableCell>
                      <TableCell className="whitespace-normal">
                        <RolePermissions role={role} />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            <Pagination
              pagination={query.data.pagination}
              onPageChange={setPage}
              disabled={query.isFetching || Boolean(seconds)}
            />
          </>
        ) : (
          <p className="text-muted-foreground">{m.keylo_roles_empty()}</p>
        ))}
    </div>
  )
}
