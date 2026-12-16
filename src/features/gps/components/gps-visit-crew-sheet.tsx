import { useRef, useState } from 'react'
import { useForm } from '@tanstack/react-form'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useServerFn } from '@tanstack/react-start'
import { IconDeviceFloppy, IconUsersGroup } from '@tabler/icons-react'
import { toast } from 'sonner'
import { Alert, AlertDescription } from '#/components/ui/alert'
import { Badge } from '#/components/ui/badge'
import { Button } from '#/components/ui/button'
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from '#/components/ui/field'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#/components/ui/select'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '#/components/ui/sheet'
import { Skeleton } from '#/components/ui/skeleton'
import { Spinner } from '#/components/ui/spinner'
import { Textarea } from '#/components/ui/textarea'
import {
  formatAttendanceDateTime,
  formatWorkedTime,
} from '#/features/attendance/attendance.rules'
import { saveGpsVisitCrewCorrection } from '../gps-visit-crew.functions'
import { gpsVisitCrewKey, gpsVisitCrewOptions } from '../gps-visit-crew.queries'
import { gpsVisitCrewFormSchema } from '../gps-visit-crew.schemas'
import type { GpsVisitCrewFormValues } from '../gps-visit-crew.schemas'

type CrewData = Extract<
  Awaited<
    ReturnType<NonNullable<ReturnType<typeof gpsVisitCrewOptions>['queryFn']>>
  >,
  { ok: true }
>['value']

const outcomeBadges = {
  recorded: null,
  ineligible: { label: 'არ ითვლება', variant: 'secondary' },
  removed: { label: 'ამოღებულია', variant: 'secondary' },
} as const

/**
 * HR corrects who was in the vehicle on a recorded GPS job visit (task I of the overtime task
 * list): remove the wrong person, add a missing one, or both to replace one with the other.
 * The server checks the permission, the open payroll month and that nobody changes their own pay.
 */
export function GpsVisitCrewSheet({
  actorId,
  visitId,
  onSaved,
}: {
  actorId: string
  visitId: string
  /** Refreshes the caller's views, such as the payroll review sheet. */
  onSaved: () => Promise<void> | void
}) {
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const popupRef = useRef<HTMLDivElement>(null)
  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        if (!busy) setOpen(next)
      }}
    >
      <SheetTrigger
        render={<Button variant="outline" depth="raised" size="xs" />}
      >
        <IconUsersGroup data-icon="inline-start" aria-hidden="true" />
        შემსრულებლები
      </SheetTrigger>
      <SheetContent
        ref={popupRef}
        initialFocus={popupRef}
        side="right"
        showCloseButton={!busy}
        className="gap-0 data-[side=right]:w-full data-[side=right]:sm:max-w-xl motion-reduce:transition-none"
      >
        <SheetHeader className="shrink-0 border-b border-border/60 px-5 py-4 pr-12 md:px-6">
          <div className="flex items-center gap-3">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary md:size-9">
              <IconUsersGroup className="size-icon-lg" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <SheetTitle className="text-section-title">
                GPS ვიზიტის შემსრულებლები
              </SheetTitle>
              <SheetDescription className="text-caption">
                ვინ იყო მანქანაში ამ ვიზიტზე
              </SheetDescription>
            </div>
          </div>
        </SheetHeader>
        <div className="app-scrollbar min-h-0 flex-1 overflow-y-auto p-4 md:p-6">
          {open ? (
            <CrewBody
              actorId={actorId}
              visitId={visitId}
              onPending={setBusy}
              onSaved={async () => {
                setOpen(false)
                await onSaved()
              }}
            />
          ) : null}
        </div>
      </SheetContent>
    </Sheet>
  )
}

function CrewBody({
  actorId,
  visitId,
  onPending,
  onSaved,
}: {
  actorId: string
  visitId: string
  onPending: (pending: boolean) => void
  onSaved: () => Promise<void>
}) {
  const query = useQuery(gpsVisitCrewOptions(actorId, visitId))
  if (query.isPending)
    return (
      <div
        role="status"
        aria-busy="true"
        aria-label="შემსრულებლები იტვირთება"
        className="flex flex-col gap-3"
      >
        <Skeleton aria-hidden="true" className="h-20 w-full rounded-xl" />
        <Skeleton aria-hidden="true" className="h-40 w-full rounded-xl" />
      </div>
    )
  if (query.isError || !query.data.ok)
    return (
      <Alert variant="destructive">
        <AlertDescription>
          {query.data && !query.data.ok
            ? query.data.message
            : 'შემსრულებლები ვერ ჩაიტვირთა. სცადეთ ხელახლა.'}
        </AlertDescription>
      </Alert>
    )
  return (
    <CrewForm
      data={query.data.value}
      actorId={actorId}
      onPending={onPending}
      onSaved={onSaved}
    />
  )
}

function CrewForm({
  data,
  actorId,
  onPending,
  onSaved,
}: {
  data: CrewData
  actorId: string
  onPending: (pending: boolean) => void
  onSaved: () => Promise<void>
}) {
  const call = useServerFn(saveGpsVisitCrewCorrection)
  const client = useQueryClient()
  const mutation = useMutation({
    mutationFn: (values: GpsVisitCrewFormValues) =>
      call({
        data: {
          visitId: data.visit.id,
          removeEmployeeId: values.removeEmployeeId || null,
          addEmployeeId: values.addEmployeeId || null,
          reason: values.reason,
        },
      }),
    retry: false,
  })
  const counted = data.crew.filter((member) => member.outcome === 'recorded')
  const names = new Map(
    [...data.crew, ...data.candidates].map((person) => [
      person.employeeId,
      person.name,
    ]),
  )
  const form = useForm({
    defaultValues: {
      removeEmployeeId: '',
      addEmployeeId: '',
      reason: '',
    } satisfies GpsVisitCrewFormValues,
    validators: { onSubmit: gpsVisitCrewFormSchema },
    onSubmit: async ({ value }) => {
      onPending(true)
      const result = await mutation.mutateAsync(value).catch(() => null)
      onPending(false)
      if (!result?.ok) {
        toast.error(
          result?.message ?? 'შემსრულებლები ვერ შეიცვალა. სცადეთ ხელახლა.',
        )
        return
      }
      toast.success('შემსრულებლები შესწორდა.')
      await client.invalidateQueries({
        queryKey: gpsVisitCrewKey(actorId, data.visit.id),
      })
      await onSaved()
    },
  })
  const { visit } = data
  return (
    <div className="flex flex-col gap-section-gap">
      <dl className="grid grid-cols-2 gap-3 rounded-xl border border-border/60 bg-muted/30 p-4 text-sm">
        <div className="col-span-2 flex flex-col gap-1">
          <dt className="text-caption">სამუშაო</dt>
          <dd className="font-medium">{visit.jobTitle}</dd>
        </div>
        <div className="flex flex-col gap-1">
          <dt className="text-caption">ზონაში შესვლა</dt>
          <dd className="font-medium tabular-nums">
            {formatAttendanceDateTime(visit.confirmedEntryAt, visit.timezone)}
          </dd>
        </div>
        <div className="flex flex-col gap-1">
          <dt className="text-caption">ზონიდან გასვლა</dt>
          <dd className="font-medium tabular-nums">
            {visit.confirmedExitAt
              ? formatAttendanceDateTime(visit.confirmedExitAt, visit.timezone)
              : 'ჯერ ზონაშია'}
          </dd>
        </div>
        <div className="col-span-2 flex flex-col gap-1">
          <dt className="text-caption">შემსრულებლები</dt>
          <dd className="flex flex-wrap gap-1.5">
            {data.crew.length === 0 ? (
              <span className="text-muted-foreground">
                შემსრულებლები არ არის
              </span>
            ) : (
              data.crew.map((member) => {
                const badge = outcomeBadges[member.outcome]
                return (
                  <Badge
                    key={member.employeeId}
                    variant={badge ? badge.variant : 'blue'}
                  >
                    {member.name}
                    {badge ? ` · ${badge.label}` : ''}
                  </Badge>
                )
              })
            )}
          </dd>
        </div>
        {visit.onSiteSeconds > 0 ? (
          <div className="col-span-2 flex flex-col gap-1">
            <dt className="text-caption">დრო ზონაში</dt>
            <dd className="font-medium tabular-nums">
              {formatWorkedTime(visit.onSiteSeconds)}
            </dd>
          </div>
        ) : null}
      </dl>

      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault()
          void form.handleSubmit()
        }}
        className="flex flex-col gap-section-gap"
      >
        <fieldset disabled={mutation.isPending} className="contents">
          <FieldGroup className="gap-group-gap">
            <form.Field name="removeEmployeeId">
              {(field) => (
                <Field>
                  <FieldLabel htmlFor="crew-remove">
                    ამოსაღები თანამშრომელი
                  </FieldLabel>
                  <Select
                    value={field.state.value}
                    onValueChange={(next) =>
                      field.handleChange(typeof next === 'string' ? next : '')
                    }
                  >
                    <SelectTrigger id="crew-remove" className="w-full">
                      <SelectValue>
                        {names.get(field.state.value) ?? 'არავინ'}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectGroup>
                        <SelectItem value="">არავინ</SelectItem>
                        {counted.map((member) => (
                          <SelectItem
                            key={member.employeeId}
                            value={member.employeeId}
                          >
                            {member.name}
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                  <FieldDescription>
                    მისი GPS დრო ამ ვიზიტზე აღარ ჩაითვლება.
                  </FieldDescription>
                </Field>
              )}
            </form.Field>
            <form.Field name="addEmployeeId">
              {(field) => (
                <Field data-invalid={!field.state.meta.isValid}>
                  <FieldLabel htmlFor="crew-add">
                    დასამატებელი თანამშრომელი
                  </FieldLabel>
                  <Select
                    value={field.state.value}
                    onValueChange={(next) =>
                      field.handleChange(typeof next === 'string' ? next : '')
                    }
                  >
                    <SelectTrigger
                      id="crew-add"
                      className="w-full"
                      aria-invalid={!field.state.meta.isValid}
                    >
                      <SelectValue>
                        {names.get(field.state.value) ?? 'არავინ'}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectGroup>
                        <SelectItem value="">არავინ</SelectItem>
                        {data.candidates.map((person) => (
                          <SelectItem
                            key={person.employeeId}
                            value={person.employeeId}
                          >
                            {person.name}
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                  <FieldDescription>
                    მიიღებს ვიზიტის იგივე შესვლას, გასვლას და დროს, რადგან დრო
                    მანქანას ეკუთვნის.
                  </FieldDescription>
                  <FieldError errors={field.state.meta.errors} />
                </Field>
              )}
            </form.Field>
            <form.Field name="reason">
              {(field) => (
                <Field data-invalid={!field.state.meta.isValid}>
                  <FieldLabel htmlFor="crew-reason">
                    მიზეზი{' '}
                    <span className="font-normal text-muted-foreground">
                      (არასავალდებულო)
                    </span>
                  </FieldLabel>
                  <Textarea
                    id="crew-reason"
                    className="min-h-16"
                    maxLength={500}
                    placeholder="მაგალითად: სამუშაოზე ნიკას ნაცვლად ლევანი წავიდა"
                    value={field.state.value}
                    onBlur={field.handleBlur}
                    onChange={(event) => field.handleChange(event.target.value)}
                    aria-invalid={!field.state.meta.isValid}
                    aria-describedby="crew-reason-description crew-reason-error"
                  />
                  <FieldDescription id="crew-reason-description">
                    ცარიელის დატოვებისას ისტორიაში ავტომატური შენიშვნა
                    ჩაიწერება.
                  </FieldDescription>
                  <FieldError
                    id="crew-reason-error"
                    errors={field.state.meta.errors}
                  />
                </Field>
              )}
            </form.Field>
          </FieldGroup>
          <form.Subscribe selector={(state) => state.isSubmitting}>
            {(pending) => (
              <div className="flex justify-end">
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
                    <IconDeviceFloppy
                      data-icon="inline-start"
                      aria-hidden="true"
                    />
                  )}
                  შემსრულებლების შენახვა
                </Button>
              </div>
            )}
          </form.Subscribe>
        </fieldset>
      </form>

      {data.history.length > 0 ? (
        <section
          aria-label="ცვლილებების ისტორია"
          className="flex flex-col gap-2"
        >
          <h3 className="text-sm font-semibold">ცვლილებების ისტორია</h3>
          <ul className="flex flex-col gap-2">
            {data.history.map((change) => (
              <li
                key={change.id}
                className="rounded-lg border border-border/60 bg-muted/20 p-3 text-xs"
              >
                <p className="font-medium text-foreground">
                  {[
                    change.removedName
                      ? `ამოღებულია: ${change.removedName}`
                      : null,
                    change.addedName
                      ? `დამატებულია: ${change.addedName}`
                      : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
                <p className="text-muted-foreground">
                  {change.actorName} ·{' '}
                  {formatAttendanceDateTime(change.createdAt, visit.timezone)}
                  {change.source === 'job_assignment'
                    ? ' · სამუშაოს შემსრულებლების ცვლილება'
                    : ''}
                </p>
                <p className="text-muted-foreground">{change.reason}</p>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  )
}
