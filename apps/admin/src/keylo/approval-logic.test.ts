import { describe, expect, it } from 'vitest'

import {
  approvalActions,
  canSubmitAnnouncementApproval,
  reviewerEligible,
  validDecision,
} from './approval-logic'

const approval = {
  requester_id: 'requester',
  status: 'pending' as const,
  execution_status: 'not_started' as const,
  expires_at: '2027-01-01T00:00:00Z',
}
const context = {
  userId: 'requester',
  view: 'requested' as const,
  canRead: true,
  canReview: false,
  canPublish: true,
  now: Date.parse('2026-12-26T00:00:00Z'),
}

describe('公告审批操作', () => {
  it('只允许申请人撤回待审批申请和执行已批准申请', () => {
    expect(approvalActions(approval, context)).toEqual(['withdraw'])
    expect(approvalActions({ ...approval, status: 'approved' }, context)).toEqual(['execute'])
    expect(
      approvalActions({ ...approval, status: 'approved', execution_status: 'succeeded' }, context),
    ).toEqual([])
    expect(approvalActions(approval, { ...context, canRead: false })).toEqual([])
    expect(approvalActions(approval, { ...context, now: Date.parse(approval.expires_at) })).toEqual(
      [],
    )
  })

  it('只允许指定待办中的有权限且非申请人审阅', () => {
    const reviewer = { ...context, userId: 'reviewer', view: 'assigned' as const, canReview: true }
    expect(approvalActions(approval, reviewer)).toEqual(['approve', 'reject'])
    expect(approvalActions(approval, { ...reviewer, userId: 'requester' })).toEqual([])
    expect(approvalActions(approval, { ...reviewer, view: 'requested' })).toEqual([])
    expect(approvalActions(approval, { ...reviewer, canReview: false })).toEqual([])
  })

  it('驳回必须提供不超过 500 字符且无控制字符的说明', () => {
    expect(validDecision('reject', ' ')).toBe(false)
    expect(validDecision('reject', '原因\n第二行')).toBe(false)
    expect(validDecision('reject', '\n原因')).toBe(false)
    expect(validDecision('reject', '字'.repeat(501))).toBe(false)
    expect(validDecision('reject', '原因')).toBe(true)
    expect(validDecision('approve', '')).toBe(true)
  })
})

describe('提交公告审批', () => {
  const draft = { status: 'draft' as const, ends_at: null }
  const binding = { etag: `"${'a'.repeat(64)}"`, data: draft }
  it('只提交仍为同一版本且未过期的草稿', () => {
    expect(canSubmitAnnouncementApproval(binding, binding.etag, context.now)).toBe(true)
    expect(canSubmitAnnouncementApproval(binding, '"changed"', context.now)).toBe(false)
    expect(
      canSubmitAnnouncementApproval(
        { ...binding, data: { ...draft, status: 'published' } },
        binding.etag,
        context.now,
      ),
    ).toBe(false)
    expect(
      canSubmitAnnouncementApproval(
        { ...binding, data: { ...draft, ends_at: '2026-01-01T00:00:00Z' } },
        binding.etag,
        context.now,
      ),
    ).toBe(false)
  })
})

it('只列出有效且同时具有审批和公告读取权限的成员', () => {
  const permissions = ['organization.approvals.review', 'organization.announcements.read']
  expect(reviewerEligible('active', permissions)).toBe(true)
  expect(reviewerEligible('disabled', permissions)).toBe(false)
  expect(reviewerEligible('active', permissions.slice(0, 1))).toBe(false)
})
