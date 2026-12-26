/** 产品入口只转发 Keylo API，保留请求路径、来源和 Cookie。 */
export function keyloApiProxy(origin: string) {
  const error = () =>
    new Error('KEYLO_API_ORIGIN 必须是无凭据、路径和查询参数的 HTTP 或 HTTPS 来源')
  if (!URL.canParse(origin)) {
    throw error()
  }
  const url = new URL(origin)
  if (
    !['http:', 'https:'].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.pathname !== '/' ||
    url.search ||
    url.hash
  ) {
    throw error()
  }
  return {
    '^/api/v1(?:/|\\?|$)': { target: url.origin, changeOrigin: true },
  }
}
