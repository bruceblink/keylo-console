const maxFileBytes = 1_048_576

/** 保留原始字节。服务端仍会校验文件名、编码和内容。 */
export async function fileUploadInput(file: File) {
  const name = file.name
  const match = /^(.+)\.(txt|csv)$/iu.exec(name)
  if (
    !match ||
    name.trim() !== name ||
    /[\p{Cc}/\\]/u.test(name) ||
    new TextEncoder().encode(name).length > 255 ||
    file.size < 1 ||
    file.size > maxFileBytes
  ) {
    return undefined
  }
  const bytes = new Uint8Array(await file.arrayBuffer())
  let content: string
  try {
    content = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    return undefined
  }
  if (
    Array.from(content).some((char) => /\p{Cc}/u.test(char) && !['\t', '\r', '\n'].includes(char))
  ) {
    return undefined
  }
  let binary = ''
  for (let index = 0; index < bytes.length; index += 8192) {
    binary += String.fromCharCode(...bytes.subarray(index, index + 8192))
  }
  return {
    name,
    media_type: match[2].toLowerCase() === 'csv' ? ('text/csv' as const) : ('text/plain' as const),
    content_base64: btoa(binary),
  }
}

export function saveTransferDownload({ blob, filename }: { blob: Blob; filename: string }) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.append(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}
