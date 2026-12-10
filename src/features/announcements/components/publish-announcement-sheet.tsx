import { useRef, useState } from 'react'
import { useForm, useStore } from '@tanstack/react-form'
import { useQueryClient } from '@tanstack/react-query'
import { IconPlus, IconSend, IconSpeakerphone } from '@tabler/icons-react'
import { toast } from 'sonner'
import { Button } from '#/components/ui/button'
import { Input } from '#/components/ui/input'
import { Textarea } from '#/components/ui/textarea'
import { Spinner } from '#/components/ui/spinner'
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from '#/components/ui/field'
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '#/components/ui/sheet'
import {
  announcementFormSchema,
  announcementPublication,
} from '../announcements.schemas'
import type { AnnouncementForm } from '../announcements.schemas'
import { DEFAULT_BANNER_ICON } from '../announcements.banner'
import { AnnouncementDeliveryField } from './announcement-delivery-field'
import {
  BannerExpiryField,
  BannerIconField,
  BannerPreview,
  BannerToneField,
} from './announcement-banner-fields'
import { announcementKeys } from '../announcements.queries'
import { createAnnouncement } from '../announcements.functions'
import { notificationKeys } from '#/features/notifications/notifications.queries'

const DEFAULT_ANNOUNCEMENT_FORM: AnnouncementForm = {
  title: '',
  body: '',
  delivery: 'modal',
  bannerTone: 'info',
  showBannerIcon: true,
  bannerIcon: DEFAULT_BANNER_ICON.info,
  bannerExpiresOn: '',
}

export function PublishAnnouncementSheet({
  actorId,
  onPublished,
}: {
  actorId: string
  onPublished: () => void
}) {
  const [open, setOpen] = useState(false)
  const [error, setError] = useState('')
  const popupRef = useRef<HTMLDivElement>(null)
  const operation = useRef<{ id: string; signature: string } | null>(null)
  const client = useQueryClient()
  const form = useForm({
    // New announcements open as a modal by default; publishers can pick a banner or inbox delivery.
    defaultValues: DEFAULT_ANNOUNCEMENT_FORM,
    validators: { onSubmit: announcementFormSchema },
    onSubmit: async ({ value }) => {
      setError('')
      // Only the selected delivery's settings take part in the retry signature and payload.
      const signature = JSON.stringify(announcementPublication(value, ''))
      if (operation.current?.signature !== signature)
        operation.current = { id: crypto.randomUUID(), signature }
      try {
        const result = await createAnnouncement({
          data: announcementPublication(value, operation.current.id),
        })
        if (!result.ok) throw new Error(result.message)
        await Promise.all([
          client.invalidateQueries({ queryKey: announcementKeys.all(actorId) }),
          client.invalidateQueries({ queryKey: notificationKeys.own(actorId) }),
        ])
        toast.success('განცხადება გამოქვეყნებულია.')
        operation.current = null
        form.reset()
        setOpen(false)
        onPublished()
      } catch {
        const message =
          'განცხადება ვერ გამოქვეყნდა. გადაამოწმეთ მონაცემები და სცადეთ ხელახლა.'
        setError(message)
        toast.error(message)
      }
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
        <form
          noValidate
          className="flex min-h-0 flex-1 flex-col"
          onSubmit={(event) => {
            event.preventDefault()
            void form.handleSubmit()
          }}
        >
          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5 sm:px-6">
            <FieldGroup className="gap-4">
              <form.Field name="title">
                {(field) => (
                  <Field data-invalid={!field.state.meta.isValid}>
                    <FieldLabel htmlFor="announcement-title">
                      სათაური{' '}
                      <span aria-hidden="true" className="text-destructive">
                        *
                      </span>
                    </FieldLabel>
                    <Input
                      id="announcement-title"
                      className="h-control-md"
                      required
                      maxLength={160}
                      disabled={pending}
                      value={field.state.value}
                      onChange={(event) =>
                        field.handleChange(event.target.value)
                      }
                      onBlur={field.handleBlur}
                      aria-invalid={!field.state.meta.isValid}
                      aria-describedby="announcement-title-error"
                    />
                    <FieldError
                      id="announcement-title-error"
                      errors={field.state.meta.errors}
                    />
                  </Field>
                )}
              </form.Field>
              <form.Field name="body">
                {(field) => (
                  <Field data-invalid={!field.state.meta.isValid}>
                    <FieldLabel htmlFor="announcement-body">
                      ტექსტი{' '}
                      <span aria-hidden="true" className="text-destructive">
                        *
                      </span>
                    </FieldLabel>
                    <Textarea
                      id="announcement-body"
                      className="min-h-48"
                      required
                      rows={10}
                      maxLength={10000}
                      disabled={pending}
                      value={field.state.value}
                      onChange={(event) =>
                        field.handleChange(event.target.value)
                      }
                      onBlur={field.handleBlur}
                      aria-invalid={!field.state.meta.isValid}
                      aria-describedby="announcement-body-error"
                    />
                    <FieldError
                      id="announcement-body-error"
                      errors={field.state.meta.errors}
                    />
                  </Field>
                )}
              </form.Field>
              <form.Field name="delivery">
                {(field) => (
                  <AnnouncementDeliveryField
                    value={field.state.value}
                    disabled={pending}
                    onChange={field.handleChange}
                  />
                )}
              </form.Field>
              <form.Subscribe selector={(state) => state.values}>
                {(values) =>
                  values.delivery === 'banner' ? (
                    <div className="flex flex-col gap-4 rounded-xl border border-border/60 bg-muted/25 p-4">
                      <form.Field name="bannerTone">
                        {(field) => (
                          <BannerToneField
                            value={field.state.value}
                            disabled={pending}
                            onChange={(tone) => {
                              // Follow the tone's default icon until the publisher picks their own.
                              if (
                                values.bannerIcon ===
                                DEFAULT_BANNER_ICON[field.state.value]
                              )
                                form.setFieldValue(
                                  'bannerIcon',
                                  DEFAULT_BANNER_ICON[tone],
                                )
                              field.handleChange(tone)
                            }}
                          />
                        )}
                      </form.Field>
                      <form.Field name="showBannerIcon">
                        {(field) => (
                          <BannerIconField
                            show={field.state.value}
                            icon={values.bannerIcon}
                            disabled={pending}
                            onShowChange={field.handleChange}
                            onIconChange={(icon) =>
                              form.setFieldValue('bannerIcon', icon)
                            }
                          />
                        )}
                      </form.Field>
                      <form.Field name="bannerExpiresOn">
                        {(field) => (
                          <BannerExpiryField
                            value={field.state.value}
                            disabled={pending}
                            errors={field.state.meta.errors}
                            onChange={field.handleChange}
                            onBlur={field.handleBlur}
                          />
                        )}
                      </form.Field>
                      <BannerPreview
                        title={values.title}
                        body={values.body}
                        tone={values.bannerTone}
                        icon={values.showBannerIcon ? values.bannerIcon : null}
                      />
                    </div>
                  ) : null
                }
              </form.Subscribe>
              {error ? (
                <p role="alert" className="text-sm text-destructive">
                  {error}
                </p>
              ) : null}
            </FieldGroup>
          </div>
          <SheetFooter className="shrink-0 flex-col-reverse gap-2 border-t border-border/60 px-5 py-4 sm:flex-row sm:justify-end sm:px-6">
            <SheetClose
              render={
                <Button
                  variant="outline"
                  depth="raised"
                  className="w-full sm:w-auto"
                  disabled={pending}
                />
              }
            >
              გაუქმება
            </SheetClose>
            <Button
              depth="raised"
              type="submit"
              disabled={pending}
              aria-busy={pending}
              className="w-full sm:w-auto sm:min-w-36"
            >
              {pending ? (
                <Spinner data-icon="inline-start" aria-hidden="true" />
              ) : (
                <IconSend data-icon="inline-start" aria-hidden="true" />
              )}
              გამოქვეყნება
            </Button>
          </SheetFooter>
        </form>
      </SheetContent>
    </Sheet>
  )
}
