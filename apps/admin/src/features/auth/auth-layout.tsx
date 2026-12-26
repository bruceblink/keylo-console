import './auth-layout.css'

import { Logo } from '@/assets/logo'
import { LocaleSwitch } from '@/components/locale-switch'
import { GlareHover } from '@/components/ui/glare-hover'
import { useTheme } from '@/context/theme-provider'
import { useSiteName } from '@/lib/startup-config'
import { cn } from '@/lib/utils'
import { m } from '@/paraglide/messages.js'

type AuthLayoutProps = {
  children: React.ReactNode
}

export function AuthLayout({ children }: AuthLayoutProps) {
  const siteName = useSiteName()
  const { resolvedTheme, themeColors } = useTheme()

  return (
    <main className="bg-muted/60 flex min-h-svh items-center justify-center px-4 py-6 sm:p-8">
      <div className="bg-card text-card-foreground shadow-foreground/5 grid w-full max-w-5xl overflow-hidden rounded-3xl border shadow-xl md:grid-cols-[0.9fr_1.1fr]">
        <GlareHover className="auth-brand isolate flex min-h-28 px-6 py-5 sm:px-9 md:min-h-[38rem] md:p-9 max-md:[&>[data-slot=glare]]:hidden">
          <div className="relative z-10 flex max-w-[72%] min-w-0 items-center gap-2.5 self-center md:max-w-full md:gap-3 md:self-start">
            <Logo alt="" className="size-9 md:size-11" />
            <div className="grid min-w-0 gap-0.5">
              <span className="text-lg font-semibold tracking-tight wrap-anywhere md:text-xl">
                {siteName}
              </span>
              <span className="auth-brand-tagline text-xs leading-snug md:text-sm">
                {m.app_tagline()}
              </span>
            </div>
          </div>
        </GlareHover>
        <div
          className={cn(
            'auth-form-panel relative flex min-w-0 items-center justify-center px-5 pt-12 pb-8 sm:px-10 md:py-12',
            !themeColors[resolvedTheme] && 'auth-form-default',
          )}
        >
          <div className="absolute end-3 top-2 md:end-4 md:top-4">
            <LocaleSwitch />
          </div>
          <div className="w-full max-w-sm">{children}</div>
        </div>
      </div>
    </main>
  )
}
