export function hasControl(value: string) {
  return Array.from(value).some((character) => {
    const code = character.codePointAt(0)!
    return code < 32 || (code >= 127 && code <= 159)
  })
}

export function validUsername(value: string) {
  return (
    Boolean(value) &&
    value.trim() === value &&
    !hasControl(value) &&
    new TextEncoder().encode(value).length <= 255
  )
}

export function validPassword(value: string) {
  const bytes = new TextEncoder().encode(value).length
  return (
    bytes >= 8 &&
    bytes <= 72 &&
    /[A-Z]/.test(value) &&
    /[a-z]/.test(value) &&
    /[0-9]/.test(value) &&
    /[!@#$%^&*()_+\-=[\]{}|;':",./<>?]/.test(value)
  )
}
