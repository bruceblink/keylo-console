import { expect, it } from 'vitest'

import { fileUploadInput } from './transfer-logic'

it('上传保留 UTF-8 原始字节并按扩展名选择类型', async () => {
  const bytes = new TextEncoder().encode('名称,值\r\n示例,𠮷\t\n')
  const input = await fileUploadInput(new File([bytes], '字典.CSV'))
  expect(input?.media_type).toBe('text/csv')
  expect(input?.name).toBe('字典.CSV')
  expect(Array.from(atob(input!.content_base64), (char) => char.charCodeAt(0))).toEqual([...bytes])
  expect((await fileUploadInput(new File(['文本'], '说明.txt')))?.media_type).toBe('text/plain')
})

it('拒绝空文件、超限、错误扩展名、非法编码和控制字符', async () => {
  const invalid = [
    new File([], 'empty.csv'),
    new File(['a'.repeat(1_048_577)], 'large.txt'),
    new File(['a'], 'file.json'),
    new File(['a'], '.csv'),
    new File(['a'], ' file.csv'),
    new File([new Uint8Array([0xff])], 'bad.csv'),
    new File(['a\u0000b'], 'bad.txt'),
  ]
  expect(await Promise.all(invalid.map(fileUploadInput))).toEqual(invalid.map(() => undefined))
  expect((await fileUploadInput(new File(['a'.repeat(1_048_576)], 'limit.txt')))?.name).toBe(
    'limit.txt',
  )
})
