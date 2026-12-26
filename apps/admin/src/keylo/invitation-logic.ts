import { validPassword, validUsername } from './account-validation'
import { type AcceptInvitationRequest } from './contracts'

type InvitationIssues = Partial<
  Record<keyof AcceptInvitationRequest, 'required' | 'invalid' | 'password'>
>

/** 与安装账号使用相同的用户名和密码规则。凭证有效性由服务核验。 */
export function validateInvitationAccount(value: AcceptInvitationRequest): InvitationIssues {
  const issues: InvitationIssues = {}
  if (!value.invitation_credential.trim()) {
    issues.invitation_credential = 'required'
  }
  if (!value.username) {
    issues.username = 'required'
  } else if (!validUsername(value.username)) {
    issues.username = 'invalid'
  }
  if (!value.password) {
    issues.password = 'required'
  } else if (!validPassword(value.password)) {
    issues.password = 'password'
  }
  return issues
}
