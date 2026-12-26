import { cn } from '@/lib/utils'
import { type ImgHTMLAttributes } from 'react'

export function Logo({ className, alt = '', ...props }: ImgHTMLAttributes<HTMLImageElement>) {
  return (
    <img
      src="/images/keylo-mark.png"
      alt={alt}
      width={192}
      height={192}
      draggable={false}
      className={cn('size-7 shrink-0 object-contain select-none', className)}
      {...props}
    />
  )
}
