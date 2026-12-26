import { m } from '@/paraglide/messages.js'

import { resourcesEnabled, type BusinessScope } from './business-access'
import { type OrganizationPermission } from './contracts'
import { useFeedback } from './feedback'
import { useOperationScope } from './member-write'
import { useOrgAccess } from './org-access'
import { useKeylo } from './store'
import { saveTransferDownload } from './transfer-logic'

export function useTransferAccess(scope: BusinessScope) {
  const { bootstrap, session, transitioning, logoutUncertain, organizationUncertain } = useKeylo()
  function can(permission: OrganizationPermission) {
    return (
      scope.type === 'organization' &&
      scope.organizationId === session?.active_organization_id &&
      resourcesEnabled(bootstrap) &&
      !transitioning &&
      !logoutUncertain &&
      !organizationUncertain &&
      session.permissions.includes(permission)
    )
  }
  const exportAllowed =
    can('organization.dictionaries.export') && can('organization.dictionaries.read')
  const importAllowed =
    can('organization.dictionaries.import') &&
    can('organization.dictionaries.read') &&
    can('organization.dictionaries.write') &&
    can('organization.files.read') &&
    can('organization.files.download')
  return { can, exportAllowed, importAllowed }
}

/** 下载仅在当前会话和页面内完成，离开页面后丢弃响应。 */
export function useTransferDownload() {
  const feedback = useFeedback()
  const begin = useOperationScope()
  const { handleError } = useOrgAccess()
  function download(read: (signal: AbortSignal) => Promise<{ blob: Blob; filename: string }>) {
    void feedback.run(async () => {
      const scope = begin()
      try {
        const result = await read(scope.signal)
        scope.check()
        saveTransferDownload(result)
      } catch (error) {
        if (!scope.signal.aborted) {
          await handleError(error)
          throw error
        }
      } finally {
        scope.end()
      }
    })
  }
  return { feedback, download }
}

export const jobStatusLabels = {
  queued: m.keylo_transfer_queued,
  running: m.keylo_transfer_running,
  succeeded: m.keylo_transfer_succeeded,
  failed: m.keylo_transfer_failed,
  cancelled: m.keylo_transfer_cancelled,
}

export const jobErrorLabels = {
  source_changed: m.keylo_transfer_source_changed,
  permission_denied: m.keylo_transfer_permission_denied,
  attempts_exhausted: m.keylo_transfer_attempts_exhausted,
  invalid_import_file: m.keylo_transfer_invalid_import_file,
}

export function jobKindLabel(kind: 'dictionary_csv_export' | 'dictionary_csv_import') {
  return kind === 'dictionary_csv_export' ? m.keylo_transfer_export() : m.keylo_transfer_import()
}
