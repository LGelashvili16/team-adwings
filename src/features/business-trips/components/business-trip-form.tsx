import { useId, useState } from 'react'
import type { ReactNode } from 'react'
import { IconDeviceFloppy, IconRoute, IconUsers } from '@tabler/icons-react'
import { DatePicker } from '#/components/common/date-picker'
import { Alert, AlertDescription } from '#/components/ui/alert'
import { Button } from '#/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '#/components/ui/card'
import { Field, FieldError, FieldLabel } from '#/components/ui/field'
import { Input } from '#/components/ui/input'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from '#/components/ui/input-group'
import { Spinner } from '#/components/ui/spinner'
import { tripShapeIssue } from '../business-trips.rules'
import { useBusinessTripForm } from '../hooks/use-business-trip-form'
import { TripMembersSection } from './trip-members-section'
import { TripPayPreview } from './trip-pay-preview'
import { TripStopsSection } from './trip-stops-section'
import type { BusinessTripFormValues } from '../business-trips.schemas'

function Required() {
  return (
    <span aria-hidden="true" className="text-destructive">
      *
    </span>
  )
}

/** Create and edit form of a trip; a cancelled trip shows it read-only. */
export function BusinessTripForm({
  actorId,
  initial,
  initialNames,
  tripId,
  revision,
  readOnly = false,
  office,
  canPreviewPay = false,
  children,
  onSaved,
}: {
  actorId: string
  initial: BusinessTripFormValues
  /** The current office, the default start; null before it is set on the jobs map. */
  office: { latitude: number; longitude: number } | null
  initialNames: Readonly<Record<string, string>>
  tripId?: string
  revision?: number
  readOnly?: boolean
  /** The account may see salary-based amounts, so the pay preview is offered. */
  canPreviewPay?: boolean
  /**
   * Shown after the form's own cards and above the save bar, such as a saved trip's route and
   * history, so the bar stays pinned to the bottom of the screen over the whole page.
   */
  children?: ReactNode
  onSaved: (tripId: string) => void
}) {
  const [names, setNames] = useState(initialNames)
  const { form, error, pending, followTripDates } = useBusinessTripForm({
    initial,
    tripId,
    revision,
    onSaved,
  })
  const disabled = readOnly || pending
  const formId = useId()

  // The save bar sits in a wrapper that also holds `children`, so it stays pinned to the bottom of
  // the screen over the whole page. `children` stay outside the <form>: their dialogs render in
  // portals, and a submit there would otherwise bubble through React to this form and save the trip.
  return (
    <div className="flex flex-col gap-section-gap">
      <form
        id={formId}
        noValidate
        className="flex flex-col gap-section-gap"
        onSubmit={(event) => {
          event.preventDefault()
          void form.handleSubmit()
        }}
      >
        {/* Grouping and mapping: who and when on the left, where on the wider right beside its map. */}
        <div className="grid gap-section-gap lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
          <div className="flex min-w-0 flex-col gap-section-gap">
            <Card className="shadow-card">
              <CardHeader>
                <CardTitle className="text-card-title">ძირითადი</CardTitle>
              </CardHeader>
              <CardContent className="grid gap-group-gap sm:grid-cols-2">
                <form.Field name="title">
                  {(field) => (
                    <Field
                      className="sm:col-span-2"
                      data-invalid={!field.state.meta.isValid}
                    >
                      <FieldLabel htmlFor="trip-title">
                        დასახელება <Required />
                      </FieldLabel>
                      <Input
                        id="trip-title"
                        required
                        maxLength={120}
                        disabled={disabled}
                        placeholder="მაგალითად: ბათუმის ობიექტის მონტაჟი"
                        value={field.state.value}
                        onChange={(event) =>
                          field.handleChange(event.target.value)
                        }
                        onBlur={field.handleBlur}
                        aria-invalid={!field.state.meta.isValid}
                        aria-describedby="trip-title-error"
                      />
                      <FieldError
                        id="trip-title-error"
                        errors={field.state.meta.errors}
                      />
                    </Field>
                  )}
                </form.Field>
                <form.Field
                  name="startDate"
                  listeners={{
                    onChange: ({ value }) => followTripDates({ start: value }),
                  }}
                >
                  {(field) => (
                    <Field data-invalid={!field.state.meta.isValid}>
                      <FieldLabel htmlFor="trip-start">
                        დაწყება <Required />
                      </FieldLabel>
                      <DatePicker
                        id="trip-start"
                        required
                        value={field.state.value}
                        disabled={disabled}
                        invalid={!field.state.meta.isValid}
                        onChange={field.handleChange}
                        onBlur={field.handleBlur}
                      />
                      <FieldError
                        id="trip-start-error"
                        errors={field.state.meta.errors}
                      />
                    </Field>
                  )}
                </form.Field>
                <form.Field
                  name="endDate"
                  listeners={{
                    onChange: ({ value }) => followTripDates({ end: value }),
                  }}
                >
                  {(field) => (
                    <Field data-invalid={!field.state.meta.isValid}>
                      <FieldLabel htmlFor="trip-end">
                        დასრულება <Required />
                      </FieldLabel>
                      <form.Subscribe
                        selector={(state) => state.values.startDate}
                      >
                        {(start) => (
                          <DatePicker
                            id="trip-end"
                            required
                            value={field.state.value}
                            minimum={start}
                            disabled={disabled}
                            invalid={!field.state.meta.isValid}
                            onChange={field.handleChange}
                            onBlur={field.handleBlur}
                          />
                        )}
                      </form.Subscribe>
                      <FieldError
                        id="trip-end-error"
                        errors={field.state.meta.errors}
                      />
                    </Field>
                  )}
                </form.Field>
                <form.Field name="dailyAllowance">
                  {(field) => (
                    <Field data-invalid={!field.state.meta.isValid}>
                      <FieldLabel htmlFor="trip-allowance">
                        დღიური ანაზღაურება <Required />
                      </FieldLabel>
                      <InputGroup>
                        <InputGroupInput
                          id="trip-allowance"
                          required
                          inputMode="decimal"
                          disabled={disabled}
                          value={field.state.value}
                          onChange={(event) =>
                            field.handleChange(event.target.value)
                          }
                          onBlur={field.handleBlur}
                          aria-invalid={!field.state.meta.isValid}
                          aria-describedby="trip-allowance-error trip-allowance-help"
                        />
                        <InputGroupAddon align="inline-end">₾</InputGroupAddon>
                      </InputGroup>
                      <FieldError
                        id="trip-allowance-error"
                        errors={field.state.meta.errors}
                      />
                    </Field>
                  )}
                </form.Field>
                <p
                  id="trip-allowance-help"
                  className="text-caption self-end pb-2.5 sm:pb-2"
                >
                  თითოეულ თანამშრომელს, მივლინების ყოველ დღეზე.
                </p>
              </CardContent>
            </Card>

            <Card className="shadow-card lg:flex-1">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-card-title">
                  <IconUsers
                    className="size-icon-md text-muted-foreground"
                    aria-hidden="true"
                  />
                  თანამშრომლები
                </CardTitle>
              </CardHeader>
              <CardContent className="flex flex-1 flex-col">
                <TripMembersSection
                  actorId={actorId}
                  form={form}
                  names={names}
                  disabled={disabled}
                  onName={(employeeId, fullName) =>
                    setNames((current) => ({
                      ...current,
                      [employeeId]: fullName,
                    }))
                  }
                />
              </CardContent>
            </Card>
          </div>

          <Card className="min-w-0 shadow-card">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-card-title">
                <IconRoute
                  className="size-icon-md text-muted-foreground"
                  aria-hidden="true"
                />
                მარშრუტი
              </CardTitle>
            </CardHeader>
            <CardContent>
              <TripStopsSection
                actorId={actorId}
                form={form}
                office={office}
                disabled={disabled}
              />
            </CardContent>
          </Card>
        </div>

        {canPreviewPay && !readOnly ? (
          <TripPayPreview
            form={form}
            names={names}
            tripId={tripId}
            revision={revision}
          />
        ) : null}
      </form>

      {children}

      <form.Subscribe
        selector={(state) => ({
          attempted: state.submissionAttempts > 0,
          issue: tripShapeIssue(state.values),
          invalid: state.errors.length > 0,
        })}
      >
        {({ attempted, issue, invalid }) =>
          attempted && (issue || invalid) ? (
            <Alert variant="destructive" role="alert">
              <AlertDescription>
                {issue ?? 'გადაამოწმეთ მონიშნული ველები.'}
              </AlertDescription>
            </Alert>
          ) : null
        }
      </form.Subscribe>
      {error ? (
        <Alert variant="destructive" role="alert">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}

      {!readOnly ? (
        // A floating bar keeps the save action and what will be saved in view on long trips.
        <div className="sticky bottom-3 z-(--z-sticky) flex flex-col gap-3 rounded-2xl border bg-background/85 p-3 shadow-popover backdrop-blur-md sm:flex-row sm:items-center sm:justify-between md:px-4 supports-[backdrop-filter]:bg-background/70">
          <form.Subscribe
            selector={(state) => ({
              stops: state.values.stops.length,
              members: state.values.members.length,
            })}
          >
            {({ stops, members }) => (
              <p className="text-caption tabular-nums" aria-live="polite">
                {stops} ადგილი · {members} თანამშრომელი
              </p>
            )}
          </form.Subscribe>
          <Button
            type="submit"
            form={formId}
            disabled={pending}
            aria-busy={pending}
            className="w-full min-w-40 sm:w-auto"
          >
            {pending ? (
              <Spinner aria-hidden="true" data-icon="inline-start" />
            ) : (
              <IconDeviceFloppy data-icon="inline-start" aria-hidden="true" />
            )}
            {pending
              ? 'მარშრუტი ითვლება...'
              : tripId
                ? 'შენახვა'
                : 'მივლინების შექმნა'}
          </Button>
        </div>
      ) : null}
    </div>
  )
}
