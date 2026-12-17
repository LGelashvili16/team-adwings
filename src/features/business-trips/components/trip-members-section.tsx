import { IconTrash, IconUser } from '@tabler/icons-react'
import { DatePicker } from '#/components/common/date-picker'
import { Button } from '#/components/ui/button'
import { Field, FieldError, FieldLabel } from '#/components/ui/field'
import { BUSINESS_TRIP_MAX_MEMBERS } from '../business-trips.rules'
import { TripMemberPicker } from './trip-member-picker'
import type { BusinessTripForm } from '../hooks/use-business-trip-form'

/**
 * The people on the trip, each with their own first and last day inside the trip (decision 9).
 * Names are kept beside the form because the form itself only holds employee ids.
 */
export function TripMembersSection({
  actorId,
  form,
  names,
  disabled,
  onName,
}: {
  actorId: string
  form: BusinessTripForm
  names: Readonly<Record<string, string>>
  disabled: boolean
  onName: (employeeId: string, fullName: string) => void
}) {
  return (
    <form.Field name="members" mode="array">
      {(membersField) => {
        const members = membersField.state.value
        return (
          <div className="flex flex-1 flex-col gap-group-gap">
            {members.length === 0 ? (
              <p className="flex flex-1 items-center justify-center rounded-xl border border-dashed bg-muted/20 px-4 py-6 text-center text-body text-muted-foreground">
                დაამატეთ თანამშრომლები, ვინც მივლინებაში მიდის.
              </p>
            ) : (
              <ul
                className="flex flex-col gap-3"
                aria-label="მივლინების თანამშრომლები"
              >
                {members.map((member, index) => {
                  const name = names[member.employeeId] ?? 'თანამშრომელი'
                  return (
                    <li
                      key={member.employeeId}
                      className="relative flex flex-col gap-3 rounded-xl border bg-background/60 p-3"
                    >
                      <div className="flex min-w-0 items-center gap-3 pr-10">
                        <span
                          aria-hidden="true"
                          className="flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground"
                        >
                          <IconUser className="size-icon-md" />
                        </span>
                        <span className="text-label break-words">{name}</span>
                      </div>
                      <form.Subscribe
                        selector={(state) => ({
                          start: state.values.startDate,
                          end: state.values.endDate,
                        })}
                      >
                        {({ start, end }) => (
                          <div className="grid gap-3 sm:grid-cols-2">
                            <form.Field name={`members[${index}].startDate`}>
                              {(field) => (
                                <Field data-invalid={!field.state.meta.isValid}>
                                  <FieldLabel
                                    htmlFor={`trip-member-start-${index}`}
                                    className="text-caption"
                                  >
                                    პირველი დღე
                                  </FieldLabel>
                                  <DatePicker
                                    required
                                    id={`trip-member-start-${index}`}
                                    value={field.state.value}
                                    minimum={start}
                                    maximum={end}
                                    disabled={disabled}
                                    invalid={!field.state.meta.isValid}
                                    onChange={field.handleChange}
                                    onBlur={field.handleBlur}
                                  />
                                  <FieldError
                                    id={`trip-member-start-${index}-error`}
                                    errors={field.state.meta.errors}
                                  />
                                </Field>
                              )}
                            </form.Field>
                            <form.Field name={`members[${index}].endDate`}>
                              {(field) => (
                                <Field data-invalid={!field.state.meta.isValid}>
                                  <FieldLabel
                                    htmlFor={`trip-member-end-${index}`}
                                    className="text-caption"
                                  >
                                    ბოლო დღე
                                  </FieldLabel>
                                  <DatePicker
                                    required
                                    id={`trip-member-end-${index}`}
                                    value={field.state.value}
                                    minimum={start}
                                    maximum={end}
                                    disabled={disabled}
                                    invalid={!field.state.meta.isValid}
                                    onChange={field.handleChange}
                                    onBlur={field.handleBlur}
                                  />
                                  <FieldError
                                    id={`trip-member-end-${index}-error`}
                                    errors={field.state.meta.errors}
                                  />
                                </Field>
                              )}
                            </form.Field>
                          </div>
                        )}
                      </form.Subscribe>
                      <div className="absolute top-2.5 right-2.5">
                        <Button
                          type="button"
                          size="icon-sm"
                          variant="ghost"
                          disabled={disabled}
                          aria-label={`${name}: მივლინებიდან ამოღება`}
                          title="ამოღება"
                          className="text-destructive"
                          onClick={() => membersField.removeValue(index)}
                        >
                          <IconTrash aria-hidden="true" />
                        </Button>
                      </div>
                    </li>
                  )
                })}
              </ul>
            )}
            <div>
              <TripMemberPicker
                actorId={actorId}
                selectedIds={members.map((member) => member.employeeId)}
                disabled={
                  disabled || members.length >= BUSINESS_TRIP_MAX_MEMBERS
                }
                onAdd={(candidate) => {
                  onName(candidate.employeeId, candidate.fullName)
                  const values = form.state.values
                  membersField.pushValue({
                    employeeId: candidate.employeeId,
                    startDate: values.startDate,
                    endDate: values.endDate,
                  })
                }}
              />
            </div>
          </div>
        )
      }}
    </form.Field>
  )
}
