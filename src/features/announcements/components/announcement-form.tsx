import { useState } from 'react'
import { useForm, useStore } from '@tanstack/react-form'
import { IconDeviceFloppy, IconSend } from '@tabler/icons-react'
import { Button } from '#/components/ui/button'
import { Input } from '#/components/ui/input'
import { Textarea } from '#/components/ui/textarea'
import { Spinner } from '#/components/ui/spinner'
import { Switch } from '#/components/ui/switch'
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from '#/components/ui/field'
import { SheetClose, SheetFooter } from '#/components/ui/sheet'
import { announcementFormSchema } from '../announcements.schemas'
import type { AnnouncementForm } from '../announcements.schemas'
import { DEFAULT_BANNER_ICON } from '../announcements.banner'
import type { AnnouncementListItem } from '../announcements.types'
import { AnnouncementDeliveryField } from './announcement-delivery-field'
import {
  BannerExpiryField,
  BannerIconField,
  BannerPreview,
  BannerToneField,
} from './announcement-banner-fields'

export const DEFAULT_ANNOUNCEMENT_FORM: AnnouncementForm = {
  title: '',
  body: '',
  delivery: 'modal',
  bannerTone: 'info',
  showBannerIcon: true,
  bannerIcon: DEFAULT_BANNER_ICON.info,
  bannerExpiresOn: '',
  remind: false,
}

/** Form values for editing a published announcement; its delivery type is shown but locked. */
export function announcementFormValues(
  item: AnnouncementListItem,
): AnnouncementForm {
  const tone = item.banner?.tone ?? 'info'
  return {
    title: item.title,
    body: item.body,
    delivery: item.banner ? 'banner' : item.showOnLogin ? 'modal' : 'inbox',
    bannerTone: tone,
    showBannerIcon: item.banner ? item.banner.icon !== null : true,
    bannerIcon: item.banner?.icon ?? DEFAULT_BANNER_ICON[tone],
    bannerExpiresOn: item.banner?.expiresOn ?? '',
    remind: false,
  }
}

/**
 * Owns an announcement form. Throwing from `onSave` keeps the values with a Georgian error;
 * the caller owns toasts, closing and any reset. `onPendingChange` lets a parent that does not
 * hold the form block closing while it saves.
 */
export function useAnnouncementForm({
  initialValues,
  onSave,
  onPendingChange,
}: {
  initialValues: AnnouncementForm
  onSave: (value: AnnouncementForm) => Promise<void>
  onPendingChange?: (pending: boolean) => void
}) {
  const [error, setError] = useState('')
  const form = useForm({
    defaultValues: initialValues,
    validators: { onSubmit: announcementFormSchema },
    onSubmit: async ({ value }) => {
      setError('')
      onPendingChange?.(true)
      try {
        await onSave(value)
      } catch (caught) {
        setError(
          caught instanceof Error && caught.message
            ? caught.message
            : 'მოქმედება ვერ შესრულდა. სცადეთ ხელახლა.',
        )
      } finally {
        onPendingChange?.(false)
      }
    },
  })
  return { form, error }
}

/** Shared title, text, delivery and banner fields for publishing and editing. */
export function AnnouncementFormContent({
  mode,
  form,
  error,
  remindable = false,
}: {
  mode: 'create' | 'edit'
  form: ReturnType<typeof useAnnouncementForm>['form']
  error: string
  /** Editing only: whether the announcement can be shown again (modal or active banner). */
  remindable?: boolean
}) {
  const pending = useStore(form.store, (state) => state.isSubmitting)
  return (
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
                  onChange={(event) => field.handleChange(event.target.value)}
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
                  onChange={(event) => field.handleChange(event.target.value)}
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
                locked={mode === 'edit'}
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
          {mode === 'edit' && remindable ? (
            <form.Field name="remind">
              {(field) => (
                <Field
                  orientation="horizontal"
                  className="items-start justify-between gap-4 rounded-xl border border-border/60 bg-muted/25 p-4"
                >
                  <FieldContent className="gap-1">
                    <FieldLabel htmlFor="announcement-remind">
                      ხელახლა ჩვენება ყველასთვის
                    </FieldLabel>
                    <FieldDescription className="text-caption">
                      ჩართეთ, თუ ცვლილება შინაარსს ცვლის. გამორთულისას წაკითხვის
                      სტატუსი არ შეიცვლება.
                    </FieldDescription>
                  </FieldContent>
                  <Switch
                    id="announcement-remind"
                    disabled={pending}
                    checked={field.state.value}
                    onCheckedChange={field.handleChange}
                  />
                </Field>
              )}
            </form.Field>
          ) : null}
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
          ) : mode === 'edit' ? (
            <IconDeviceFloppy data-icon="inline-start" aria-hidden="true" />
          ) : (
            <IconSend data-icon="inline-start" aria-hidden="true" />
          )}
          {mode === 'edit' ? 'შენახვა' : 'გამოქვეყნება'}
        </Button>
      </SheetFooter>
    </form>
  )
}
