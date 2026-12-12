import { useRef, useState } from 'react'
import { useForm } from '@tanstack/react-form'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import {
  IconCalendarPause,
  IconCheck,
  IconSun,
  IconAdjustmentsHorizontal,
  IconInfoCircle,
} from '@tabler/icons-react'
import { Card, CardContent, CardHeader, CardTitle } from '#/components/ui/card'
import { Button } from '#/components/ui/button'
import { Input } from '#/components/ui/input'
import { Textarea } from '#/components/ui/textarea'
import { Switch } from '#/components/ui/switch'
import { Spinner } from '#/components/ui/spinner'
import { Skeleton } from '#/components/ui/skeleton'
import { Alert, AlertDescription } from '#/components/ui/alert'
import {
  Field,
  FieldLabel,
  FieldError,
  FieldGroup,
  FieldSet,
  FieldLegend,
} from '#/components/ui/field'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '#/components/ui/dialog'
import {
  dayOffSettingsQuery,
  employeeDayOffBalanceQuery,
  ownDayOffBalanceQuery,
  dayOffAllowanceKey,
} from '../day-off-allowance.queries'
import {
  updateDayOffSettings,
  updateEmployeeDayOffBalance,
} from '../day-off-allowance.functions'
import {
  saveAllowanceSettingFormSchema,
  adjustAllowanceBalanceFormSchema,
} from '../day-off-allowance.schemas'
import type { DayOffBalanceView } from '../day-off-allowance.schemas'
import { includedDayOffNote } from '../leave.presentation'
import { LoadErrorAlert } from '#/components/common/load-error-alert'

function PendingBalance() {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="ბალანსი იტვირთება"
      className="flex flex-wrap gap-control-gap"
    >
      <Skeleton className="h-11 w-32 rounded-xl" aria-hidden="true" />
      <Skeleton className="h-11 w-64 rounded-xl" aria-hidden="true" />
    </div>
  )
}
function BalanceError() {
  return (
    <LoadErrorAlert>
      Day off ბალანსი ვერ ჩაიტვირთა. განაახლეთ გვერდი.
    </LoadErrorAlert>
  )
}
export function OwnDayOffBalance({ actorId }: { actorId: string }) {
  const query = useQuery(ownDayOffBalanceQuery(actorId))
  if (query.isPending) return <PendingBalance />
  if (!query.data) return <BalanceError />
  const dayOffNote = includedDayOffNote(query.data)
  return (
    <div className="flex flex-col gap-control-gap sm:flex-row sm:flex-wrap sm:items-center">
      <div className="inline-flex w-full items-center gap-2.5 rounded-xl border border-border/70 bg-card py-1.5 pr-3.5 pl-1.5 text-xs shadow-2xs sm:w-fit md:text-sm">
        <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-sky-500/12 text-sky-600 ring-1 ring-inset ring-sky-500/20 dark:bg-sky-400/12 dark:text-sky-400 dark:ring-sky-400/20">
          <IconCalendarPause className="size-icon-sm" aria-hidden="true" />
        </span>
        <span className="text-muted-foreground">
          Day off:{' '}
          <strong className="font-semibold text-foreground tabular-nums">
            {query.data.remainingDays}
          </strong>
        </span>
      </div>
      <div className="inline-flex w-full items-center gap-2.5 rounded-xl border border-border/70 bg-card py-1.5 pr-3.5 pl-1.5 text-xs shadow-2xs sm:w-fit md:text-sm">
        <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-amber-500/12 text-amber-600 ring-1 ring-inset ring-amber-500/20 dark:bg-amber-400/12 dark:text-amber-400 dark:ring-amber-400/20">
          <IconSun className="size-icon-sm" aria-hidden="true" />
        </span>
        <span className="text-muted-foreground">
          შვებულება:{' '}
          <strong className="font-semibold text-foreground tabular-nums">
            {query.data.vacationRemainingDays}
          </strong>{' '}
          კალენდარული დღე
          {dayOffNote ? (
            <>
              {' '}
              <span aria-hidden="true">{dayOffNote.text}</span>
              <span className="sr-only">{dayOffNote.description}</span>
            </>
          ) : null}
        </span>
      </div>
    </div>
  )
}
export function EmployeeDayOffBalanceCard({
  actorId,
  userId,
  canEdit,
}: {
  actorId: string
  userId: string
  canEdit: boolean
}) {
  const query = useQuery(employeeDayOffBalanceQuery(actorId, userId))
  const [editing, setEditing] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [openSession, setOpenSession] = useState(0)
  const dialogRef = useRef<HTMLDivElement>(null)
  return (
    <Card className="rounded-2xl py-4 shadow-card sm:py-5">
      <CardHeader className="px-4 sm:px-5">
        <CardTitle className="flex items-center gap-3">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-xl border border-border/60 bg-muted/70 text-muted-foreground">
            <IconCalendarPause className="size-4" aria-hidden="true" />
          </span>
          <h2 className="text-card-title">Day off და შვებულება</h2>
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3 px-4 sm:px-5">
        {query.isPending ? (
          <div role="status" aria-busy="true" aria-label="ბალანსი იტვირთება">
            <div className="flex flex-col gap-3" aria-hidden="true">
              <div className="grid grid-cols-2 gap-3">
                <Skeleton className="h-28 rounded-xl" />
                <Skeleton className="h-28 rounded-xl" />
              </div>
              {canEdit ? <Skeleton className="h-9 rounded-lg" /> : null}
            </div>
          </div>
        ) : !query.data ? (
          <BalanceError />
        ) : (
          <>
            <dl className="grid grid-cols-2 gap-2.5 sm:gap-3">
              <div className="min-w-0 rounded-xl border border-border/70 bg-card p-3 shadow-2xs sm:p-3.5">
                <dt className="flex items-center gap-1.5 text-caption font-medium sm:gap-2">
                  <span className="flex size-6 shrink-0 items-center justify-center rounded-lg bg-sky-500/12 text-sky-600 ring-1 ring-inset ring-sky-500/20 sm:size-7 dark:bg-sky-400/12 dark:text-sky-400 dark:ring-sky-400/20">
                    <IconCalendarPause
                      className="size-3.5 sm:size-icon-sm"
                      aria-hidden="true"
                    />
                  </span>
                  <span className="truncate text-foreground">Day off</span>
                </dt>
                <dd className="mt-2.5 flex items-baseline gap-1.5">
                  <span className="text-metric tabular-nums">
                    {query.data.remainingDays}
                  </span>
                  <span className="text-caption">დღე</span>
                </dd>
                <dd className="mt-1.5 text-caption">
                  წლიური ლიმიტი: {query.data.annualDays}
                </dd>
              </div>
              <div className="min-w-0 rounded-xl border border-border/70 bg-card p-3 shadow-2xs sm:p-3.5">
                <dt className="flex items-center gap-1.5 text-caption font-medium sm:gap-2">
                  <span className="flex size-6 shrink-0 items-center justify-center rounded-lg bg-amber-500/12 text-amber-600 ring-1 ring-inset ring-amber-500/20 sm:size-7 dark:bg-amber-400/12 dark:text-amber-400 dark:ring-amber-400/20">
                    <IconSun
                      className="size-3.5 sm:size-icon-sm"
                      aria-hidden="true"
                    />
                  </span>
                  <span className="truncate text-foreground">შვებულება</span>
                </dt>
                <dd className="mt-2.5 flex items-baseline gap-1.5">
                  <span className="text-metric tabular-nums">
                    {query.data.vacationRemainingDays}
                  </span>
                  <span className="text-caption">დღე</span>
                </dd>
                <dd className="mt-1.5 text-caption">
                  წლიური ლიმიტი: {query.data.vacationAnnualDays}
                  {query.data.includedDayOffDays > 0
                    ? `, მოიცავს ${query.data.includedDayOffDays} Day off-ს`
                    : null}
                </dd>
              </div>
            </dl>
            {canEdit ? (
              <Button
                variant="outline"
                depth="raised"
                className="w-full"
                onClick={() => {
                  setOpenSession((session) => session + 1)
                  setEditing(true)
                }}
              >
                <IconAdjustmentsHorizontal
                  data-icon="inline-start"
                  aria-hidden="true"
                />
                რედაქტირება
              </Button>
            ) : null}
            <Dialog
              open={editing}
              onOpenChange={(next) => {
                if (!submitting) setEditing(next)
              }}
            >
              <DialogContent
                ref={dialogRef}
                initialFocus={dialogRef}
                aria-describedby={undefined}
                showCloseButton={!submitting}
                className="flex max-h-[90dvh] flex-col gap-0 overflow-hidden rounded-2xl p-0 shadow-popover outline-none sm:max-w-lg"
              >
                <DialogHeader className="shrink-0 border-b border-border/60 px-6 py-4 pr-12">
                  <DialogTitle className="flex items-center gap-2.5 text-card-title">
                    <span className="flex size-8 shrink-0 items-center justify-center rounded-xl border border-border/60 bg-muted/70 text-muted-foreground">
                      <IconAdjustmentsHorizontal
                        className="size-4"
                        aria-hidden="true"
                      />
                    </span>
                    ლიმიტების რედაქტირება
                  </DialogTitle>
                </DialogHeader>
                <BalanceForm
                  key={`${query.data.revision}:${openSession}`}
                  userId={userId}
                  initial={query.data}
                  onSubmittingChange={setSubmitting}
                  onCancel={() => setEditing(false)}
                  onSaved={() => setEditing(false)}
                />
              </DialogContent>
            </Dialog>
          </>
        )}
      </CardContent>
    </Card>
  )
}
function BalanceForm({
  userId,
  initial,
  onSubmittingChange,
  onCancel,
  onSaved,
}: {
  userId: string
  initial: DayOffBalanceView
  onSubmittingChange: (submitting: boolean) => void
  onCancel: () => void
  onSaved: () => void
}) {
  const client = useQueryClient()
  const [error, setError] = useState('')
  const form = useForm({
    defaultValues: {
      userId,
      annualDays: initial.annualDays,
      remainingDays: initial.remainingDays,
      vacationAnnualDays: initial.vacationAnnualDays,
      vacationRemainingDays: initial.vacationRemainingDays,
      revision: initial.revision,
      year: initial.year,
      reason: '',
    },
    validators: { onSubmit: adjustAllowanceBalanceFormSchema },
    onSubmit: async ({ value }) => {
      setError('')
      onSubmittingChange(true)
      try {
        const result = await updateEmployeeDayOffBalance({ data: value })
        if (!result.ok) {
          setError(result.message)
          toast.error(result.message)
          return
        }
        await client.invalidateQueries({ queryKey: dayOffAllowanceKey })
        toast.success('ლიმიტები განახლდა.')
        onSaved()
      } catch {
        const message =
          'ლიმიტები ვერ განახლდა. განაახლეთ მონაცემები და სცადეთ ხელახლა.'
        setError(message)
        toast.error(message)
      } finally {
        onSubmittingChange(false)
      }
    },
  })
  return (
    <form
      noValidate
      className="flex min-h-0 flex-col"
      onSubmit={(event) => {
        event.preventDefault()
        void form.handleSubmit()
      }}
    >
      <div className="min-h-0 overflow-y-auto px-6 py-5">
        <FieldGroup className="gap-4">
          <div className="rounded-xl border border-border/70 bg-muted/20 p-4">
            <FieldSet className="gap-3.5">
              <FieldLegend className="mb-3 flex items-center gap-2.5 text-sm font-semibold text-foreground">
                <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-sky-500/12 text-sky-600 ring-1 ring-inset ring-sky-500/20 dark:bg-sky-400/12 dark:text-sky-400 dark:ring-sky-400/20">
                  <IconCalendarPause className="size-4" aria-hidden="true" />
                </span>
                Day off
              </FieldLegend>
              <div className="grid gap-4 sm:grid-cols-2">
                <form.Field name="annualDays">
                  {(field) => (
                    <Field data-invalid={!field.state.meta.isValid}>
                      <FieldLabel
                        htmlFor="balance-annualDays"
                        className="gap-1"
                      >
                        წლიური ლიმიტი
                        <span aria-hidden="true" className="text-destructive">
                          *
                        </span>
                      </FieldLabel>
                      <Input
                        id="balance-annualDays"
                        type="number"
                        min={0}
                        max={366}
                        required
                        className="h-control-md tabular-nums"
                        value={
                          Number.isNaN(field.state.value)
                            ? ''
                            : field.state.value
                        }
                        onBlur={field.handleBlur}
                        onChange={(event) =>
                          field.handleChange(
                            event.target.value === ''
                              ? Number.NaN
                              : Number(event.target.value),
                          )
                        }
                        aria-invalid={!field.state.meta.isValid}
                        aria-describedby="balance-annualDays-error"
                      />
                      <FieldError
                        id="balance-annualDays-error"
                        errors={field.state.meta.errors}
                      />
                    </Field>
                  )}
                </form.Field>
                <form.Field name="remainingDays">
                  {(field) => (
                    <Field data-invalid={!field.state.meta.isValid}>
                      <FieldLabel
                        htmlFor="balance-remainingDays"
                        className="gap-1"
                      >
                        დარჩენილი დღეები
                        <span aria-hidden="true" className="text-destructive">
                          *
                        </span>
                      </FieldLabel>
                      <Input
                        id="balance-remainingDays"
                        type="number"
                        min={0}
                        max={3660}
                        required
                        className="h-control-md tabular-nums"
                        value={
                          Number.isNaN(field.state.value)
                            ? ''
                            : field.state.value
                        }
                        onBlur={field.handleBlur}
                        onChange={(event) =>
                          field.handleChange(
                            event.target.value === ''
                              ? Number.NaN
                              : Number(event.target.value),
                          )
                        }
                        aria-invalid={!field.state.meta.isValid}
                        aria-describedby="balance-remainingDays-error"
                      />
                      <FieldError
                        id="balance-remainingDays-error"
                        errors={field.state.meta.errors}
                      />
                    </Field>
                  )}
                </form.Field>
              </div>
            </FieldSet>
          </div>

          <div className="rounded-xl border border-border/70 bg-muted/20 p-4">
            <FieldSet className="gap-3.5">
              <FieldLegend className="mb-3 flex w-full items-center justify-between gap-2 text-sm font-semibold text-foreground">
                <span className="flex items-center gap-2.5">
                  <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-amber-500/12 text-amber-600 ring-1 ring-inset ring-amber-500/20 dark:bg-amber-400/12 dark:text-amber-400 dark:ring-amber-400/20">
                    <IconSun className="size-4" aria-hidden="true" />
                  </span>
                  შვებულება
                </span>{' '}
                <span className="text-caption font-normal">
                  კალენდარული დღე
                </span>
              </FieldLegend>
              <div className="grid gap-4 sm:grid-cols-2">
                <form.Field name="vacationAnnualDays">
                  {(field) => (
                    <Field data-invalid={!field.state.meta.isValid}>
                      <FieldLabel
                        htmlFor="balance-vacationAnnualDays"
                        className="gap-1"
                      >
                        წლიური ლიმიტი{' '}
                        <span className="sr-only">(შვებულება)</span>
                        <span aria-hidden="true" className="text-destructive">
                          *
                        </span>
                      </FieldLabel>
                      <Input
                        id="balance-vacationAnnualDays"
                        type="number"
                        min={24}
                        max={366}
                        required
                        className="h-control-md tabular-nums"
                        value={
                          Number.isNaN(field.state.value)
                            ? ''
                            : field.state.value
                        }
                        onBlur={field.handleBlur}
                        onChange={(event) =>
                          field.handleChange(
                            event.target.value === ''
                              ? Number.NaN
                              : Number(event.target.value),
                          )
                        }
                        aria-invalid={!field.state.meta.isValid}
                        aria-describedby="balance-vacationAnnualDays-error"
                      />
                      <FieldError
                        id="balance-vacationAnnualDays-error"
                        errors={field.state.meta.errors}
                      />
                    </Field>
                  )}
                </form.Field>
                <form.Field name="vacationRemainingDays">
                  {(field) => (
                    <Field data-invalid={!field.state.meta.isValid}>
                      <FieldLabel
                        htmlFor="balance-vacationRemainingDays"
                        className="gap-1"
                      >
                        დარჩენილი დღეები{' '}
                        <span className="sr-only">(შვებულება)</span>
                        <span aria-hidden="true" className="text-destructive">
                          *
                        </span>
                      </FieldLabel>
                      <Input
                        id="balance-vacationRemainingDays"
                        type="number"
                        min={0}
                        max={100000}
                        required
                        className="h-control-md tabular-nums"
                        value={
                          Number.isNaN(field.state.value)
                            ? ''
                            : field.state.value
                        }
                        onBlur={field.handleBlur}
                        onChange={(event) =>
                          field.handleChange(
                            event.target.value === ''
                              ? Number.NaN
                              : Number(event.target.value),
                          )
                        }
                        aria-invalid={!field.state.meta.isValid}
                        aria-describedby="balance-vacationRemainingDays-error"
                      />
                      <FieldError
                        id="balance-vacationRemainingDays-error"
                        errors={field.state.meta.errors}
                      />
                    </Field>
                  )}
                </form.Field>
              </div>
            </FieldSet>
          </div>

          <form.Field name="reason">
            {(field) => (
              <Field data-invalid={!field.state.meta.isValid}>
                <FieldLabel htmlFor="balance-reason">
                  ცვლილების მიზეზი
                </FieldLabel>
                <Textarea
                  id="balance-reason"
                  rows={2}
                  maxLength={500}
                  placeholder="მაგ: წლიური ლიმიტის განახლება"
                  value={field.state.value}
                  onBlur={field.handleBlur}
                  onChange={(event) => field.handleChange(event.target.value)}
                  aria-invalid={!field.state.meta.isValid}
                  aria-describedby="balance-reason-error"
                />
                <FieldError
                  id="balance-reason-error"
                  errors={field.state.meta.errors}
                />
              </Field>
            )}
          </form.Field>

          {error ? (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          ) : null}
        </FieldGroup>
      </div>
      <form.Subscribe selector={(state) => state.isSubmitting}>
        {(pending) => (
          <DialogFooter className="m-0 shrink-0 border-t border-border/60 px-6 py-4">
            <Button
              type="button"
              variant="outline"
              depth="raised"
              className="w-full sm:w-auto"
              disabled={pending}
              onClick={onCancel}
            >
              გაუქმება
            </Button>
            <Button
              type="submit"
              depth="raised"
              className="w-full sm:w-auto"
              disabled={pending}
              aria-busy={pending}
            >
              {pending ? (
                <Spinner data-icon="inline-start" aria-hidden="true" />
              ) : (
                <IconCheck data-icon="inline-start" aria-hidden="true" />
              )}
              შენახვა
            </Button>
          </DialogFooter>
        )}
      </form.Subscribe>
    </form>
  )
}
export function DayOffSettingsCard({ canEdit }: { canEdit: boolean }) {
  const query = useQuery(dayOffSettingsQuery())
  return (
    <Card className="rounded-2xl shadow-card [--card-spacing:--spacing(5)] sm:[--card-spacing:--spacing(6)]">
      <CardHeader className="border-b border-border/60">
        <CardTitle className="text-card-title">
          Day off-ისა და შვებულების ლიმიტები
        </CardTitle>
      </CardHeader>
      <CardContent>
        {query.isPending ? (
          <div
            role="status"
            aria-busy="true"
            aria-label="პარამეტრები იტვირთება"
          >
            <div className="grid gap-6 md:grid-cols-2" aria-hidden="true">
              <Skeleton className="h-56 w-full" />
              <Skeleton className="h-56 w-full" />
            </div>
          </div>
        ) : !query.data ? (
          <BalanceError />
        ) : (
          <SettingsForm
            key={query.data.revision}
            initial={query.data}
            canEdit={canEdit}
          />
        )}
      </CardContent>
    </Card>
  )
}
function SettingsForm({
  initial,
  canEdit,
}: {
  initial: {
    defaultDays: number
    resetYearly: boolean
    revision: number
    defaultVacationDays?: number
  }
  canEdit: boolean
}) {
  const client = useQueryClient()
  const [error, setError] = useState('')
  const form = useForm({
    defaultValues: {
      ...initial,
      defaultVacationDays: initial.defaultVacationDays ?? 24,
    },
    validators: { onSubmit: saveAllowanceSettingFormSchema },
    onSubmit: async ({ value }) => {
      setError('')
      try {
        const result = await updateDayOffSettings({ data: value })
        if (!result.ok) {
          setError(result.message)
          toast.error(result.message)
          return
        }
        await client.invalidateQueries({ queryKey: dayOffAllowanceKey })
        toast.success('Day off წესი შენახულია.')
      } catch {
        const message =
          'წესი ვერ შეინახა. განაახლეთ მონაცემები და სცადეთ ხელახლა.'
        setError(message)
        toast.error(message)
      }
    },
  })
  return (
    <form
      noValidate
      className="flex flex-col gap-5"
      onSubmit={(event) => {
        event.preventDefault()
        void form.handleSubmit()
      }}
    >
      <div className="grid gap-6 md:grid-cols-2 md:gap-8">
        <FieldSet className="min-w-0 gap-5">
          <FieldLegend className="flex items-center gap-2.5 text-card-title">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-sky-500/12 text-sky-600 ring-1 ring-inset ring-sky-500/20 dark:bg-sky-400/12 dark:text-sky-400 dark:ring-sky-400/20">
              <IconCalendarPause className="size-4" aria-hidden="true" />
            </span>
            Day off
          </FieldLegend>
          <form.Field name="defaultDays">
            {(field) => (
              <Field data-invalid={!field.state.meta.isValid}>
                <FieldLabel htmlFor="default-day-offs">
                  საწყისი ლიმიტი (დღე)
                  <span aria-hidden="true" className="text-destructive">
                    *
                  </span>
                </FieldLabel>
                <Input
                  id="default-day-offs"
                  type="number"
                  className="h-control-md tabular-nums"
                  min={0}
                  max={366}
                  required
                  disabled={!canEdit}
                  value={
                    Number.isNaN(field.state.value) ? '' : field.state.value
                  }
                  onBlur={field.handleBlur}
                  onChange={(event) =>
                    field.handleChange(event.target.valueAsNumber)
                  }
                  aria-invalid={!field.state.meta.isValid}
                  aria-describedby="default-day-offs-info default-day-offs-error"
                />
                <FieldError
                  id="default-day-offs-error"
                  errors={field.state.meta.errors}
                />
              </Field>
            )}
          </form.Field>
          <form.Field name="resetYearly">
            {(field) => (
              <Field
                orientation="horizontal"
                className="rounded-xl border border-border/60 bg-muted/25 p-4"
              >
                <FieldLabel htmlFor="reset-day-offs">
                  ბალანსის წლიური განახლება 1 იანვარს
                </FieldLabel>
                <Switch
                  id="reset-day-offs"
                  disabled={!canEdit}
                  checked={field.state.value}
                  onCheckedChange={field.handleChange}
                  aria-describedby="default-day-offs-info"
                />
              </Field>
            )}
          </form.Field>
          <Alert variant="info" role="note" id="default-day-offs-info">
            <IconInfoCircle aria-hidden="true" />
            <AlertDescription>
              საწყისი ლიმიტი ახალი თანამშრომლებისთვისაა. გამორთვისას ნაშთი
              ინახება; ჩართვა მომდევნო 1 იანვრიდან მოქმედებს.
            </AlertDescription>
          </Alert>
        </FieldSet>
        <FieldSet className="min-w-0 gap-5">
          <FieldLegend className="flex items-center gap-2.5 text-card-title">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-amber-500/12 text-amber-600 ring-1 ring-inset ring-amber-500/20 dark:bg-amber-400/12 dark:text-amber-400 dark:ring-amber-400/20">
              <IconSun className="size-4" aria-hidden="true" />
            </span>
            შვებულება
          </FieldLegend>
          <form.Field name="defaultVacationDays">
            {(field) => (
              <Field data-invalid={!field.state.meta.isValid}>
                <FieldLabel htmlFor="default-vacation-days">
                  შვებულების წლიური ლიმიტი (კალენდარული დღე)
                  <span aria-hidden="true" className="text-destructive">
                    *
                  </span>
                </FieldLabel>
                <Input
                  id="default-vacation-days"
                  className="h-control-md tabular-nums"
                  required
                  type="number"
                  min={24}
                  max={366}
                  disabled={!canEdit}
                  value={
                    Number.isNaN(field.state.value) ? '' : field.state.value
                  }
                  onBlur={field.handleBlur}
                  onChange={(event) =>
                    field.handleChange(event.target.valueAsNumber)
                  }
                  aria-invalid={!field.state.meta.isValid}
                  aria-describedby="vacation-days-info vacation-days-error"
                />
                <FieldError
                  id="vacation-days-error"
                  errors={field.state.meta.errors}
                />
              </Field>
            )}
          </form.Field>
          <Alert variant="info" role="note" id="vacation-days-info">
            <IconInfoCircle aria-hidden="true" />
            <AlertDescription>
              ლიმიტი ახალი თანამშრომლებისთვისაა. დღეები ყოველ 1 იანვარს ემატება,
              გამოუყენებელი ნაშთი ინახება და Day off არ მცირდება.
            </AlertDescription>
          </Alert>
        </FieldSet>
      </div>
      {canEdit ? (
        <>
          {error ? (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          ) : null}
          <form.Subscribe selector={(state) => state.isSubmitting}>
            {(pending) => (
              <Button
                type="submit"
                className="h-control-md w-full sm:w-auto sm:self-end"
                depth="raised"
                disabled={pending}
                aria-busy={pending}
              >
                {pending ? <Spinner aria-hidden="true" /> : null}წესის შენახვა
              </Button>
            )}
          </form.Subscribe>
        </>
      ) : null}
    </form>
  )
}
