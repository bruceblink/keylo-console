import { announcementExpired, utcMicros } from './announcement-logic'

type ApprovalState = {
  requester_id: string
  status: 'pending' | 'approved' | 'rejected' | 'withdrawn' | 'expired'
  execution_status: 'not_started' | 'succeeded' | 'failed'
  expires_at: string
}

export type ApprovalAction = 'approve' | 'reject' | 'withdraw' | 'execute'
export type ApprovalView = 'requested' | 'assigned'

export function reviewerEligible(status: 'active' | 'disabled', permissions: readonly string[]) {
  return (
    status === 'active' &&
    permissions.includes('organization.approvals.review') &&
    permissions.includes('organization.announcements.read')
  )
}

/** 审批待办由服务端按指定成员筛选。申请人身份和当前权限仍须单独核对。 */
export function approvalActions(
  approval: ApprovalState,
  context: {
    userId: string
    view: ApprovalView
    canRead: boolean
    canReview: boolean
    canPublish: boolean
    now: number
  },
): ApprovalAction[] {
  const expires = utcMicros(approval.expires_at)
  if (!context.canRead || expires === undefined || expires <= BigInt(context.now) * 1000n) {
    return []
  }
  const requester = approval.requester_id === context.userId
  if (requester && context.view === 'requested' && approval.status === 'pending') {
    return ['withdraw']
  }
  if (
    requester &&
    context.view === 'requested' &&
    context.canPublish &&
    approval.status === 'approved' &&
    approval.execution_status === 'not_started'
  ) {
    return ['execute']
  }
  if (
    !requester &&
    context.view === 'assigned' &&
    context.canReview &&
    approval.status === 'pending'
  ) {
    return ['approve', 'reject']
  }
  return []
}

export function validDecision(decision: 'approve' | 'reject', comment: string) {
  const value = comment.trim()
  return (
    (decision !== 'reject' || value.length > 0) &&
    Array.from(value).length <= 500 &&
    !/\p{Cc}/u.test(comment)
  )
}

/** 申请必须绑定刚读取的公告强 ETag。服务端继续核验版本和过期时间。 */
export function canSubmitAnnouncementApproval(
  current: { etag: string; data: { status: string; ends_at: string | null } },
  expectedEtag: string,
  now: number,
) {
  return (
    /^"[0-9a-f]{64}"$/.test(expectedEtag) &&
    current.etag === expectedEtag &&
    current.data.status === 'draft' &&
    !announcementExpired(current.data.ends_at, now)
  )
}
