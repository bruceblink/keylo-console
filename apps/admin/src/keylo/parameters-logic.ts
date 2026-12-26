import {
  organizationParameterUpdateSchema,
  platformParameterUpdateSchema,
  type Parameter,
} from './business-contracts'

/** 按参数类型解析输入。空文本是合法值，整数必须完整匹配。 */
export function parameterInput(parameter: Parameter, text: string, checked: boolean) {
  const value =
    parameter.value_type === 'boolean'
      ? checked
      : parameter.value_type === 'integer'
        ? /^(?:[1-9]|10)$/.test(text)
          ? Number(text)
          : undefined
        : text
  if (value === undefined || !organizationParameterUpdateSchema.safeParse({ value }).success) {
    return undefined
  }
  return value
}

export function platformParameterInput(
  parameter: Parameter,
  text: string,
  checked: boolean,
  overridable: boolean,
) {
  const value = parameterInput(parameter, text, checked)
  const parsed = platformParameterUpdateSchema.safeParse({ value, overridable })
  return parsed.success ? parsed.data : undefined
}
