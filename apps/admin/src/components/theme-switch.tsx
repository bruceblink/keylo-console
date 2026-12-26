import { Button } from '@/components/ui/button'
import { DropdownMenuItem } from '@/components/ui/dropdown-menu'
import { useTheme } from '@/context/theme-provider'
import { cn } from '@/lib/utils'
import { m } from '@/paraglide/messages.js'
import { Check, Moon, Sun } from 'lucide-react'

export function ThemeSwitch() {
  const { resolvedTheme, setTheme } = useTheme()
  const nextTheme = resolvedTheme === 'dark' ? 'light' : 'dark'

  const toggleTheme = () => {
    const systemTheme = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
    setTheme(nextTheme === systemTheme ? 'system' : nextTheme)
  }

  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      className="rounded-full"
      aria-label={nextTheme === 'dark' ? m.theme_switch_to_dark() : m.theme_switch_to_light()}
      onClick={toggleTheme}
    >
      <Sun
        aria-hidden="true"
        className="size-[1.2rem] scale-100 rotate-0 transition-all dark:scale-0 dark:-rotate-90"
      />
      <Moon
        aria-hidden="true"
        className="absolute size-[1.2rem] scale-0 rotate-90 transition-all dark:scale-100 dark:rotate-0"
      />
    </Button>
  )
}

export function ThemeMenuItems() {
  const { theme, setTheme } = useTheme()

  return (
    <>
      <DropdownMenuItem onClick={() => setTheme('light')}>
        {m.theme_light()}
        <Check size={14} className={cn('ms-auto', theme !== 'light' && 'hidden')} />
      </DropdownMenuItem>
      <DropdownMenuItem onClick={() => setTheme('dark')}>
        {m.theme_dark()}
        <Check size={14} className={cn('ms-auto', theme !== 'dark' && 'hidden')} />
      </DropdownMenuItem>
      <DropdownMenuItem onClick={() => setTheme('system')}>
        {m.theme_system()}
        <Check size={14} className={cn('ms-auto', theme !== 'system' && 'hidden')} />
      </DropdownMenuItem>
    </>
  )
}
