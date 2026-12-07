import { useRef, useState } from 'react'
import { useForm } from '@tanstack/react-form'
import { useMutation } from '@tanstack/react-query'
import { toast } from 'sonner'
import {
  IconAlertCircle,
  IconCalendarUser,
  IconInfoCircle,
  IconDeviceFloppy,
  IconTrash,
  IconX,
} from '@tabler/icons-react'
import { DatePicker } from '#/components/common/date-picker'
import { Alert, AlertDescription } from '#/components/ui/alert'
import { Button } from '#/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '#/components/ui/card'
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from '#/components/ui/field'
import {
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
  SheetFooter,
} from '#/components/ui/sheet'
import { Spinner } from '#/components/ui/spinner'
import { Switch } from '#/components/ui/switch'
import { DraftSheet } from '#/components/common/draft-sheet'
import { employmentFormSchema } from '../employment.schemas'
import {
  discardEmployeeEmployment,
  updateEmployeeEmployment,
} from '../employment.functions'
import { EmploymentDates } from './employment-periods-table'
import type { EmploymentPeriod } from '../employment.types'

export type EmploymentDraft = {
  key: number
  revision: number
  mode: 'create' | 'edit' | 'void'
  period: EmploymentPeriod | null
}

export function EmploymentEditor({
  open,
  draft,
  userId,
  name,
  today,
  onClose,
  onSaved,
}: {
  open: boolean
  draft: EmploymentDraft
  userId: string
  name: string
  today: string
  onClose: () => void
  onSaved: () => void
}) {
  const [error, setError] = useState('')
  const popupRef = useRef<HTMLDivElement>(null)
  const removing = draft.mode === 'void'
  // A current period is closed with the separate departure workflow, so the end
  // date appears only for an already-ended period or a past period being added.
  const editingEnded = draft.mode === 'edit' && Boolean(draft.period?.endDate)
  const mutation = useMutation({
    mutationFn: async (value: {
      startDate: string
      ended: boolean
      endDate: string
    }) => {
      const common = {
        userId,
        expectedRevision: draft.revision,
      }
      return removing && draft.period
        ? discardEmployeeEmployment({
            data: { ...common, periodId: draft.period.id },
          })
        : updateEmployeeEmployment({
            data: {
              ...common,
              periodId: draft.period?.id ?? null,
              startDate: value.startDate,
              endDate: value.ended && value.endDate ? value.endDate : null,
            },
          })
    },
    retry: false,
  })
  const form = useForm({
    defaultValues: {
      startDate: draft.period?.startDate ?? '',
      ended: editingEnded,
      endDate: draft.period?.endDate ?? '',
    },
    validators: {
      onSubmit: employmentFormSchema,
    },
    onSubmitInvalid: () =>
      requestAnimationFrame(() =>
        document
          .querySelector<HTMLElement>('#employment-form [aria-invalid="true"]')
          ?.focus(),
      ),
    onSubmit: async ({ value }) => {
      setError('')
      try {
        const result = await mutation.mutateAsync(value)
        if (!result.ok) {
          setError(result.message)
          toast.error(result.message)
          return
        }
        toast.success(
          removing ? 'პერიოდი გაუქმებულია.' : 'დასაქმების პერიოდი შენახულია.',
        )
        onSaved()
        onClose()
      } catch {
        const message =
          'პერიოდი ვერ შეინახა. გადაამოწმეთ წვდომა და სცადეთ ხელახლა.'
        setError(message)
        toast.error(message)
      }
    },
  })
  return (
    <form.Subscribe selector={(state) => state.isSubmitting}>
      {(pending) => (
        <DraftSheet
          open={open}
          onOpenChange={(next) => {
            if (!next && !pending) onClose()
          }}
        >
          <SheetContent
            ref={popupRef}
            initialFocus={popupRef}
            className="gap-0 data-[side=right]:w-full data-[side=right]:sm:max-w-xl"
            showCloseButton={false}
          >
            <SheetHeader className="shrink-0 border-b border-border/60 p-5 pr-16 sm:p-6 sm:pr-16">
              <SheetTitle className="flex items-center gap-2.5 text-card-title">
                <span className="flex size-8 shrink-0 items-center justify-center rounded-xl border border-border/60 bg-muted/70 text-muted-foreground">
                  {removing ? (
                    <IconTrash className="size-4" aria-hidden="true" />
                  ) : (
                    <IconCalendarUser className="size-4" aria-hidden="true" />
                  )}
                </span>
                {removing
                  ? 'პერიოდის გაუქმება'
                  : draft.mode === 'create'
                    ? 'დასაქმების პერიოდის დამატება'
                    : 'დასაქმების პერიოდის შეცვლა'}
              </SheetTitle>
              <SheetDescription className="sr-only">
                {name}: დასაქმების თარიღების დადასტურება
              </SheetDescription>
              <Button
                variant="ghost"
                size="icon"
                className="absolute top-4 right-4"
                aria-label="დახურვა"
                disabled={pending}
                onClick={onClose}
              >
                <IconX aria-hidden="true" />
              </Button>
            </SheetHeader>
            <form
              id="employment-form"
              className="flex min-h-0 flex-1 flex-col"
              noValidate
              onSubmit={(event) => {
                event.preventDefault()
                void form.handleSubmit()
              }}
            >
              <fieldset
                disabled={pending}
                className="flex min-h-0 flex-1 flex-col"
              >
                <div className="flex-1 space-y-5 overflow-y-auto p-5 sm:p-6">
                  <div className="flex items-center gap-3 rounded-xl border border-border/60 bg-muted/25 p-4">
                    <span className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-border/60 bg-background">
                      <IconCalendarUser
                        className="size-5 text-muted-foreground"
                        aria-hidden="true"
                      />
                    </span>
                    <div className="min-w-0">
                      <p className="text-caption">თანამშრომელი</p>
                      <p className="mt-1 font-medium wrap-anywhere">{name}</p>
                    </div>
                  </div>
                  {removing && draft.period ? (
                    <Alert variant="warning" role="note">
                      <IconAlertCircle aria-hidden="true" />
                      <AlertDescription className="space-y-2">
                        <p>
                          ეს პერიოდი ხელფასის გამოთვლისას აღარ გამოიყენება.
                          ცვლილების ისტორია შენარჩუნდება.
                        </p>
                        <EmploymentDates period={draft.period} />
                      </AlertDescription>
                    </Alert>
                  ) : null}
                  {!removing ? (
                    <Card className="rounded-2xl shadow-card">
                      <CardHeader>
                        <CardTitle className="text-card-title">
                          დადასტურებული თარიღები
                        </CardTitle>
                      </CardHeader>
                      <CardContent className="space-y-5">
                        <form.Field name="startDate">
                          {(field) => {
                            const invalid =
                              field.state.meta.isTouched &&
                              !field.state.meta.isValid
                            return (
                              <Field data-invalid={invalid}>
                                <FieldLabel htmlFor="employment-startDate">
                                  დაწყების თარიღი{' '}
                                  <span aria-hidden="true">*</span>
                                </FieldLabel>
                                <DatePicker
                                  id="employment-startDate"
                                  value={field.state.value}
                                  today={today}
                                  invalid={invalid}
                                  required
                                  onChange={field.handleChange}
                                  onBlur={field.handleBlur}
                                />
                                <FieldError
                                  id="employment-startDate-error"
                                  errors={
                                    invalid ? field.state.meta.errors : []
                                  }
                                />
                              </Field>
                            )
                          }}
                        </form.Field>
                        {draft.mode === 'create' ? (
                          <form.Field name="ended">
                            {(field) => (
                              <Field orientation="horizontal">
                                <div className="flex flex-1 flex-col gap-1">
                                  <FieldLabel htmlFor="employment-ended">
                                    წარსული პერიოდი
                                  </FieldLabel>
                                  <FieldDescription id="employment-ended-help">
                                    ჩართეთ უკვე დასრულებული დასაქმების
                                    დასამატებლად.
                                  </FieldDescription>
                                </div>
                                <Switch
                                  id="employment-ended"
                                  checked={field.state.value}
                                  aria-describedby="employment-ended-help"
                                  onCheckedChange={(checked) => {
                                    field.handleChange(checked)
                                    if (!checked)
                                      form.setFieldValue('endDate', '')
                                  }}
                                />
                              </Field>
                            )}
                          </form.Field>
                        ) : null}
                        <form.Subscribe
                          selector={(state) => state.values.ended}
                        >
                          {(ended) =>
                            ended ? (
                              <form.Field name="endDate">
                                {(field) => {
                                  const invalid =
                                    field.state.meta.isTouched &&
                                    !field.state.meta.isValid
                                  return (
                                    <Field data-invalid={invalid}>
                                      <FieldLabel htmlFor="employment-endDate">
                                        დასრულების თარიღი{' '}
                                        <span aria-hidden="true">*</span>
                                      </FieldLabel>
                                      <DatePicker
                                        id="employment-endDate"
                                        value={field.state.value}
                                        today={today}
                                        invalid={invalid}
                                        required
                                        onChange={field.handleChange}
                                        onBlur={field.handleBlur}
                                      />
                                      <FieldError
                                        id="employment-endDate-error"
                                        errors={
                                          invalid ? field.state.meta.errors : []
                                        }
                                      />
                                    </Field>
                                  )
                                }}
                              </form.Field>
                            ) : null
                          }
                        </form.Subscribe>
                      </CardContent>
                    </Card>
                  ) : null}
                  {!removing ? (
                    <form.Subscribe selector={(state) => state.values.ended}>
                      {(ended) => (
                        <Alert variant="info" role="note">
                          <IconInfoCircle aria-hidden="true" />
                          <AlertDescription>
                            {ended
                              ? 'მითითებული დასრულების დღე პერიოდს მოიცავს.'
                              : 'მიმდინარე დასაქმების დასასრულებლად გამოიყენეთ ღილაკი „დასაქმების დასრულება“.'}
                          </AlertDescription>
                        </Alert>
                      )}
                    </form.Subscribe>
                  ) : null}
                  <Alert variant="info" role="note">
                    <IconInfoCircle aria-hidden="true" />
                    <AlertDescription>
                      ამ თარიღებით განისაზღვრება, რომელ პერიოდზე ითვლება
                      ხელფასი. ანგარიშის წვდომა და თანამშრომლის სტატუსი ცალკე
                      იმართება.
                    </AlertDescription>
                  </Alert>
                  {error ? (
                    <Alert variant="destructive">
                      <IconAlertCircle aria-hidden="true" />
                      <AlertDescription>{error}</AlertDescription>
                    </Alert>
                  ) : null}
                </div>
                <SheetFooter className="shrink-0 border-t border-border/60 p-5 sm:flex-row sm:justify-end sm:p-6">
                  <Button
                    variant="outline"
                    depth="raised"
                    className="w-full sm:w-auto"
                    disabled={pending}
                    onClick={onClose}
                  >
                    გაუქმება
                  </Button>
                  <Button
                    type="submit"
                    depth="raised"
                    className="w-full sm:w-auto"
                    variant={removing ? 'destructive' : 'default'}
                    disabled={pending}
                    aria-busy={pending}
                  >
                    <span className="flex size-4 items-center justify-center">
                      {pending ? (
                        <Spinner aria-hidden="true" />
                      ) : removing ? (
                        <IconTrash aria-hidden="true" />
                      ) : (
                        <IconDeviceFloppy aria-hidden="true" />
                      )}
                    </span>
                    {removing ? 'პერიოდის გაუქმება' : 'შენახვა'}
                  </Button>
                </SheetFooter>
              </fieldset>
            </form>
          </SheetContent>
        </DraftSheet>
      )}
    </form.Subscribe>
  )
}
