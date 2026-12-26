import { useState } from 'react'

import { canSubmitAnnouncementApproval } from './approval-logic'
import type { BusinessScope } from './business-access'
import type { Announcement } from './business-contracts'
import type { useBusinessAccess, useBusinessDetail } from './business-ui'
import type { useBusinessWrite } from './business-write'
import { keyloClient } from './client'

export function useAnnouncementApproval({
  scope,
  id,
  etag,
  detail,
  access,
  writer,
  onSuccess,
  onVerification,
}: {
  scope: BusinessScope
  id: string | undefined
  etag: string
  detail: ReturnType<typeof useBusinessDetail<{ data: Announcement; etag: string }>>
  access: ReturnType<typeof useBusinessAccess>
  writer: ReturnType<typeof useBusinessWrite>
  onSuccess: () => void
  onVerification: () => void
}) {
  const [approvalChanged, setApprovalChanged] = useState(false)
  const [checkingApproval, setCheckingApproval] = useState(false)
  async function submitApproval() {
    if (
      scope.type !== 'organization' ||
      !id ||
      checkingApproval ||
      !access.can('publish') ||
      !access.can('read')
    ) {
      return
    }
    setCheckingApproval(true)
    try {
      const result = await detail.refetch()
      if (
        result.isError ||
        !result.data ||
        !canSubmitAnnouncementApproval(result.data, etag, Date.now())
      ) {
        setApprovalChanged(true)
        return
      }
      const current = result.data
      writer.submit(
        (operationId, proof) =>
          keyloClient.submitOrganizationApproval(
            scope.organizationId,
            { kind: 'announcement_publish', announcement_id: id },
            current.etag,
            operationId,
            proof,
          ),
        {
          onSuccess,
          onVerification,
          onConflict: async () => {
            setApprovalChanged(true)
            return detail.refetch()
          },
        },
      )
    } finally {
      setCheckingApproval(false)
    }
  }

  return {
    submitApproval,
    approvalChanged,
    checkingApproval,
    resetApproval: () => setApprovalChanged(false),
  }
}
