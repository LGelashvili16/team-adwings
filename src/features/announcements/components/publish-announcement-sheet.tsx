import { useRef, useState } from 'react'
import { useStore } from '@tanstack/react-form'
import { useQueryClient } from '@tanstack/react-query'
import { IconPlus, IconSpeakerphone } from '@tabler/icons-react'
import { toast } from 'sonner'
import { Button } from '#/components/ui/button'
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '#/components/ui/sheet'
import { notificationKeys } from '#/features/notifications/notifications.queries'
import {
  announcementFormSchema,
  announcementPublication,
} from '../announcements.schemas'
import { announcementKeys } from '../announcements.queries'
import { createAnnouncement } from '../announcements.functions'
import {
  AnnouncementFormContent,
  DEFAULT_ANNOUNCEMENT_FORM,
  useAnnouncementForm,
} from './announcement-form'

const failureMessage =
  'განცხადება ვერ გამოქვეყნდა. გადაამოწმეთ მონაცემები და სცადეთ ხელახლა.'

export function PublishAnnouncementSheet({
  actorId,
  onPublished,
}: {
  actorId: string
  onPublished: () => void
}) {
  const [open, setOpen] = useState(false)
  const popupRef = useRef<HTMLDivElement>(null)
  const operation = useRef<{ id: string; signature: string } | null>(null)
  const client = useQueryClient()
  // The form lives outside the sheet's content, so a cancelled draft is kept until published.
  const { form, error } = useAnnouncementForm({
    initialValues: DEFAULT_ANNOUNCEMENT_FORM,
    onSave: async (input) => {
      const value = announcementFormSchema.parse(input)
      // Only the selected delivery's settings take part in the retry signature and payload.
      const signature = JSON.stringify(announcementPublication(value, ''))
      if (operation.current?.signature !== signature)
        operation.current = { id: crypto.randomUUID(), signature }
      try {
        const result = await createAnnouncement({
          data: announcementPublication(value, operation.current.id),
        })
        if (!result.ok) throw new Error(result.message)
      } catch {
        toast.error(failureMessage)
        throw new Error(failureMessage)
      }
      await Promise.all([
        client.invalidateQueries({ queryKey: announcementKeys.all(actorId) }),
        client.invalidateQueries({ queryKey: notificationKeys.own(actorId) }),
      ])
      toast.success('განცხადება გამოქვეყნებულია.')
      operation.current = null
      form.reset()
      setOpen(false)
      onPublished()
    },
  })
  const pending = useStore(form.store, (state) => state.isSubmitting)
  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        if (!pending) setOpen(next)
      }}
    >
      <SheetTrigger
        render={<Button depth="raised" className="w-full sm:w-auto" />}
      >
        <IconPlus data-icon="inline-start" aria-hidden="true" />
        ახალი განცხადება
      </SheetTrigger>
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
              <IconSpeakerphone className="size-4" aria-hidden="true" />
            </span>
            ახალი განცხადება
          </SheetTitle>
        </SheetHeader>
        {/* New announcements open as a modal by default. */}
        <AnnouncementFormContent mode="create" form={form} error={error} />
      </SheetContent>
    </Sheet>
  )
}
