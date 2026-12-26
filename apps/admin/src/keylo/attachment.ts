import { localError } from './business-client-support'
import { organizationFileNameSchema } from './phase05-contracts'

/** 只接受服务返回的 UTF-8 附件名，避免路径和控制字符进入下载界面。 */
export async function readAttachment(response: Response) {
  const disposition = response.headers.get('Content-Disposition')
  const match = disposition && /^attachment;\s*filename\*=UTF-8''([^;]+)$/i.exec(disposition)
  if (
    !match ||
    response.headers.get('Content-Type')?.toLowerCase() !== 'application/octet-stream' ||
    response.headers.get('Cache-Control')?.toLowerCase() !== 'no-store' ||
    response.headers.get('X-Content-Type-Options')?.toLowerCase() !== 'nosniff'
  ) {
    throw localError('invalid_response')
  }
  let filename: string
  try {
    filename = decodeURIComponent(match[1]!)
  } catch {
    throw localError('invalid_response')
  }
  if (!organizationFileNameSchema.safeParse(filename).success) {
    throw localError('invalid_response')
  }
  return { blob: await response.blob(), filename }
}
