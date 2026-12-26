import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { formatDateTime } from '@/lib/format-date'
import { m } from '@/paraglide/messages.js'
import { Dialog as DialogPrimitive } from '@base-ui/react/dialog'
import { Megaphone } from 'lucide-react'

import { type PublishedAnnouncement } from './business-contracts'

export function PublishedAnnouncementCard({
  announcement,
}: {
  announcement: PublishedAnnouncement
}) {
  return (
    <Dialog>
      <article className="bg-card text-card-foreground grid min-w-0 gap-3 rounded-xl border p-4">
        <div className="flex items-start gap-3">
          <Megaphone aria-hidden="true" className="text-muted-foreground mt-1 size-4 shrink-0" />
          <div className="grid min-w-0 gap-1">
            <h3 className="font-semibold wrap-anywhere">{announcement.title}</h3>
            <span className="text-muted-foreground text-xs">
              {announcement.scope === 'platform'
                ? m.keylo_scope_platform()
                : m.keylo_nav_organization()}
            </span>
            <time
              dateTime={announcement.published_at}
              className="text-muted-foreground text-xs tabular-nums"
            >
              {formatDateTime(announcement.published_at)}
            </time>
          </div>
        </div>
        <DialogPrimitive.Trigger
          render={
            <Button type="button" variant="outline" size="sm" className="justify-self-start" />
          }
        >
          {m.keylo_audit_details()}
        </DialogPrimitive.Trigger>
      </article>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="wrap-anywhere">{announcement.title}</DialogTitle>
          <DialogDescription>{m.keylo_published_detail()}</DialogDescription>
        </DialogHeader>
        <p className="text-sm wrap-anywhere whitespace-pre-wrap">{announcement.body}</p>
      </DialogContent>
    </Dialog>
  )
}
