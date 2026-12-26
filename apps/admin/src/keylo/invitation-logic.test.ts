import { expect, it } from 'vitest'

import { validateInvitationAccount } from './invitation-logic'

it('接受邀请使用安装时的账号规则', () => {
  const valid = { invitation_credential: 'credential', username: 'member', password: 'Password1!' }
  expect(validateInvitationAccount(valid)).toEqual({})
  expect(validateInvitationAccount({ ...valid, invitation_credential: '' })).toEqual({
    invitation_credential: 'required',
  })
  expect(validateInvitationAccount({ ...valid, username: ' member' })).toEqual({
    username: 'invalid',
  })
  expect(validateInvitationAccount({ ...valid, username: '中'.repeat(86) })).toEqual({
    username: 'invalid',
  })
  expect(validateInvitationAccount({ ...valid, username: 'a\u0085b' })).toEqual({
    username: 'invalid',
  })
  expect(validateInvitationAccount({ ...valid, password: 'Password1' })).toEqual({
    password: 'password',
  })
  expect(validateInvitationAccount({ ...valid, password: 'A1!a' + '中'.repeat(23) })).toEqual({
    password: 'password',
  })
})
