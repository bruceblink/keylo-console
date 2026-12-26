import { useSiteName } from '@/lib/startup-config'

import { AuthFrame } from './auth-frame'

export function AuthLayout({ children }: { children: React.ReactNode }) {
  const siteName = useSiteName()
  return <AuthFrame siteName={siteName}>{children}</AuthFrame>
}
