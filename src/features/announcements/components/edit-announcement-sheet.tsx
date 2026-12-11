import { useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { IconPencil } from '@tabler/icons-react'
import { toast } from 'sonner'
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from '#/components/ui/sheet'
import { notificationKeys } from '#/features/notifications/notifications.queries'
import {
  announcementEdit,
  announcementFormSchema,
} from '../announcements.schemas'
import type { AnnouncementListItem } from '../announcements.types'
import { announcementKeys } from '../announcements.queries'
import { updateAnnouncement } from '../announcements.functions'
import {
  AnnouncementFormContent,
  announcementFormValues,
  useAnnouncementForm,
} from './announcement-form'

const fallbackMessage =
  'ცვლილებები ვერ შეინახა. გადაამოწმეთ მონაცემები და სცადეთ ხელახლა.'

/**
 * Edits a published announcement's text and banner settings. The page keeps `item` while the
 * sheet closes so its exit transition does not lose content.
 */
export function EditAnnouncementSheet({
  actorId,
  item,
  open,
  onOpenChange,
}: {
  actorId: string
  item: AnnouncementListItem | null
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const [pending, setPending] = useState(false)
  const popupRef = useRef<HTMLDivElement>(null)
  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        if (!pending) onOpenChange(next)
      }}
    >
      <SheetContent
        ref={popupRef}
        initialFocus={popupRef}
        side="right"
        showCloseButton={!pending}
        className="gap-0 data-[side=right]:w-full data-[side=right]:sm:max-w-xl"
      >
        <SheetHeader className="shrink-0 border-b border-border/60 px-5 py-4 pr-14 sm:px-6">
          <SheetTitle className="flex items-center gap-2.5 text-card-title">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-xl border border-border/60 bg-muted/70 text-muted-foreground">
              <IconPencil className="size-4" aria-hidden="true" />
            </span>
            განცხადების რედაქტირება
          </SheetTitle>
        </SheetHeader>
        {item ? (
          <EditAnnouncementForm
            // Content unmounts once closed, so every opening starts from the saved values.
            key={item.id}
            actorId={actorId}
            item={item}
            onPendingChange={setPending}
            onSaved={() => onOpenChange(false)}
          />
        ) : null}
      </SheetContent>
    </Sheet>
  )
}

function EditAnnouncementForm({
  actorId,
  item,
  onPendingChange,
  onSaved,
}: {
  actorId: string
  item: AnnouncementListItem
  onPendingChange: (pending: boolean) => void
  onSaved: () => void
}) {
  const client = useQueryClient()
  // Saved values stay in place through the closing transition; no reset to the old content.
  const { form, error } = useAnnouncementForm({
    initialValues: announcementFormValues(item),
    onPendingChange,
    onSave: async (input) => {
      const value = announcementFormSchema.parse(input)
      const result = await updateAnnouncement({
        data: announcementEdit(value, item.id),
      }).catch(() => ({ ok: false as const, message: fallbackMessage }))
      if (!result.ok) {
        toast.error(result.message || fallbackMessage)
        throw new Error(result.message || fallbackMessage)
      }
      await Promise.all([
        client.invalidateQueries({ queryKey: announcementKeys.all(actorId) }),
        client.invalidateQueries({ queryKey: notificationKeys.own(actorId) }),
      ])
      toast.success(
        value.remind
          ? 'ცვლილებები შენახულია და განცხადება ხელახლა გამოჩნდება.'
          : 'ცვლილებები შენახულია.',
      )
      onSaved()
    },
  })
  return (
    <AnnouncementFormContent
      mode="edit"
      form={form}
      error={error}
      remindable={item.remindable}
    />
  )
}
