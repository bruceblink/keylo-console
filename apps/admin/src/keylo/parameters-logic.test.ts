import { expect, it } from 'vitest'

import { type Parameter } from './business-contracts'
import { parameterInput, platformParameterInput } from './parameters-logic'

const limit: Parameter = {
  key: 'workbench.announcement_limit',
  value_type: 'integer',
  value: 5,
  default_value: 5,
  overridable: true,
  overridden: false,
}
const welcome: Parameter = {
  ...limit,
  key: 'workbench.welcome_message',
  value_type: 'string',
  value: '',
  default_value: '',
}
const activity: Parameter = {
  ...limit,
  key: 'workbench.show_activity',
  value_type: 'boolean',
  value: false,
  default_value: false,
}

it('严格解析整数和开关，不接受部分数字', () => {
  expect(parameterInput(limit, '10', false)).toBe(10)
  for (const value of ['', '0', '11', '1.5', '1e1', ' 2']) {
    expect(parameterInput(limit, value, false)).toBeUndefined()
  }
  expect(parameterInput(activity, '', true)).toBe(true)
  expect(platformParameterInput(activity, '', false, true)).toEqual({
    value: false,
    overridable: true,
  })
})

it('文本按 Unicode 字符校验并保留空值', () => {
  expect(parameterInput(welcome, '', false)).toBe('')
  expect(parameterInput(welcome, '𠮷'.repeat(120), false)).toBe('𠮷'.repeat(120))
  expect(parameterInput(welcome, '𠮷'.repeat(121), false)).toBeUndefined()
  expect(parameterInput(welcome, ' 文本', false)).toBeUndefined()
})
