import { useRef, useState } from 'react'
import { useForm, useStore } from '@tanstack/react-form'
import { IconDoorExit, IconInfoCircle } from '@tabler/icons-react'
import { toast } from 'sonner'
import { DatePicker } from '#/components/common/date-picker'
import { DraftSheet } from '#/components/common/draft-sheet'
import { Alert, AlertDescription } from '#/components/ui/alert'
import { Button } from '#/components/ui/button'
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from '#/components/ui/field'
import {
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '#/components/ui/sheet'
import { Spinner } from '#/components/ui/spinner'
import { endEmployeeEmployment } from '#/features/access/access.functions'
import { salaryToMinor } from '#/features/payroll/salary.schemas'
import {
  compensationMonths,
  employmentEndTypeSchema,
  endEmploymentFormSchema,
} from '../employment.schemas'
import { useCompensationSalary } from '../hooks/use-compensation-salary'
import { DepartureNoteField, EndTypeField } from './end-employment-fields'
import {
  CompensationAmountField,
  CompensationModeField,
  CompensationRightsNote,
} from './end-employment-compensation'
import type {
  CompensationMode,
  DepartureCompensation,
  EmploymentEndType,
} from '../employment.schemas'
import type { EmploymentPeriod } from '../employment.types'

export function EndEmploymentSheet({
  open,
  actorId,
  userId,
  name,
  today,
  revision,
  period,
  canAddCompensation = false,
  onClose,
  onSaved,
}: {
  open: boolean
  actorId: string
  userId: string
  name: string
  today: string
  revision: number
  period: EmploymentPeriod | null
  /** Whether the actor holds payroll rights; the server rechecks them. */
  canAddCompensation?: boolean
  onClose: () => void
  onSaved: () => void
}) {
  const [error, setError] = useState('')
  const popupRef = useRef<HTMLDivElement>(null)
  // Rescheduling a pending departure starts from its recorded grounds.
  const initialEndType: EmploymentEndType | '' = period?.endType ?? ''
  const form = useForm({
    defaultValues: {
      startDate: period?.startDate ?? '',
      endDate: period?.endDate ?? '',
      endType: initialEndType,
      reason: '',
      compensationMode: 'none' as CompensationMode,
      compensation: '',
    },
    validators: {
      onSubmit: endEmploymentFormSchema.refine(
        (value) => Boolean(value.startDate),
        {
          path: ['startDate'],
          message: 'მიუთითეთ დასაქმების დაწყების თარიღი.',
        },
      ),
    },
    onSubmitInvalid: () =>
      requestAnimationFrame(() =>
        document
          .querySelector<HTMLElement>(
            '#end-employment-form [aria-invalid="true"]',
          )
          ?.focus(),
      ),
    onSubmit: async ({ value }) => {
      setError('')
      try {
        // The submit validator has already rejected an empty choice; parsing narrows the type.
        const endType = employmentEndTypeSchema.parse(value.endType)
        const compensation = departureCompensation(
          canAddCompensation && endType === 'company'
            ? value.compensationMode
            : 'none',
          value.compensation,
        )
        const result = await endEmployeeEmployment({
          data: {
            userId,
            expectedRevision: revision,
            startDate: value.startDate,
            endDate: value.endDate,
            endType,
            reason: value.reason.trim(),
            compensation,
          },
        })
        if (!result.ok) {
          setError(result.message)
          toast.error(result.message)
          return
        }
        toast.success(
          [
            result.value.scheduled
              ? 'დასაქმების დასრულება დაიგეგმა.'
              : 'თანამშრომლის დასაქმება დასრულდა.',
            ...(result.value.compensation
              ? ['კომპენსაცია დაემატა უწყისს.']
              : []),
          ].join(' '),
        )
        onClose()
        onSaved()
      } catch {
        const message =
          'დასაქმება ვერ დასრულდა. გადაამოწმეთ წვდომა და სცადეთ ხელახლა.'
        setError(message)
        toast.error(message)
      }
    },
  })
  const endDate = useStore(form.store, (state) => state.values.endDate)
  const companyEnding = useStore(
    form.store,
    (state) => state.values.endType === 'company',
  )
  const manualCompensation = useStore(
    form.store,
    (state) => state.values.compensationMode === 'manual',
  )
  const salary = useCompensationSalary({
    actorId,
    userId,
    endDate,
    enabled: open && canAddCompensation && companyEnding,
  })
  const future = endDate > today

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
            className="gap-0 data-[side=right]:w-full data-[side=right]:sm:max-w-lg"
            showCloseButton={!pending}
          >
            <SheetHeader className="shrink-0 border-b border-border/60 p-5 pr-14 sm:p-6 sm:pr-14">
              <SheetTitle className="flex items-center gap-2.5 text-card-title">
                <span className="flex size-8 shrink-0 items-center justify-center rounded-xl border border-border/60 bg-muted/70 text-muted-foreground">
                  <IconDoorExit className="size-4" aria-hidden="true" />
                </span>
                დასაქმების დასრულება
              </SheetTitle>
              <SheetDescription className="wrap-anywhere">
                {name}
              </SheetDescription>
            </SheetHeader>
            <form
              id="end-employment-form"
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
                <div className="flex flex-1 flex-col gap-5 overflow-y-auto p-5 sm:p-6">
                  <Alert variant={future ? 'info' : 'warning'} role="note">
                    <IconInfoCircle aria-hidden="true" />
                    <AlertDescription>
                      {future
                        ? 'თანამშრომელს სისტემაში წვდომა ბოლო სამუშაო დღის მომდევნო დღეს, კომპანიის დროით 00:00-ზე შეუწყდება.'
                        : endDate
                          ? 'დადასტურებისთანავე თანამშრომელს შეუწყდება სისტემაში წვდომა.'
                          : 'შეგიძლიათ აირჩიოთ მომავალი თარიღი და წინასწარ დაგეგმოთ დასაქმების დასრულება.'}{' '}
                      ბოლო სამუშაო დღე დასაქმების პერიოდში ჩაითვლება. დასწრების,
                      შვებულებისა და ხელფასის ისტორია შენარჩუნდება.
                    </AlertDescription>
                  </Alert>
                  <FieldGroup>
                    {(!period
                      ? (['startDate', 'endDate'] as const)
                      : (['endDate'] as const)
                    ).map((fieldName) => (
                      <form.Field key={fieldName} name={fieldName}>
                        {(field) => {
                          const invalid = !field.state.meta.isValid
                          const id = `departure-${fieldName}`
                          return (
                            <Field data-invalid={invalid}>
                              <FieldLabel htmlFor={id}>
                                {fieldName === 'startDate'
                                  ? 'დასაქმების დაწყების თარიღი'
                                  : 'ბოლო სამუშაო დღე'}
                                <span aria-hidden="true">*</span>
                              </FieldLabel>
                              <DatePicker
                                id={id}
                                today={today}
                                value={field.state.value}
                                minimum={
                                  fieldName === 'endDate'
                                    ? period?.startDate
                                    : undefined
                                }
                                maximum={
                                  fieldName === 'startDate' ? today : undefined
                                }
                                required
                                invalid={invalid}
                                onChange={field.handleChange}
                                onBlur={field.handleBlur}
                              />
                              <FieldError
                                id={`${id}-error`}
                                errors={field.state.meta.errors}
                              />
                            </Field>
                          )
                        }}
                      </form.Field>
                    ))}
                    <form.Field
                      name="endType"
                      listeners={{
                        onChange: ({ value }) => {
                          // Compensation only applies to a company-initiated ending.
                          if (value !== 'company') {
                            form.setFieldValue('compensationMode', 'none')
                            form.setFieldValue('compensation', '')
                          }
                        },
                      }}
                    >
                      {(field) => (
                        <EndTypeField
                          value={field.state.value}
                          isValid={field.state.meta.isValid}
                          errors={field.state.meta.errors}
                          onChange={field.handleChange}
                          onBlur={field.handleBlur}
                        />
                      )}
                    </form.Field>
                    {companyEnding && !canAddCompensation ? (
                      <CompensationRightsNote />
                    ) : null}
                    {companyEnding && canAddCompensation ? (
                      <form.Field
                        name="compensationMode"
                        listeners={{
                          onChange: ({ value }) => {
                            if (value !== 'manual')
                              form.setFieldValue('compensation', '')
                          },
                        }}
                      >
                        {(field) => (
                          <CompensationModeField
                            endDate={endDate}
                            salary={salary}
                            value={field.state.value}
                            isValid={field.state.meta.isValid}
                            errors={field.state.meta.errors}
                            onChange={field.handleChange}
                            onBlur={field.handleBlur}
                          />
                        )}
                      </form.Field>
                    ) : null}
                    {companyEnding && manualCompensation ? (
                      <form.Field name="compensation">
                        {(field) => (
                          <CompensationAmountField
                            value={field.state.value}
                            isValid={field.state.meta.isValid}
                            errors={field.state.meta.errors}
                            onChange={field.handleChange}
                            onBlur={field.handleBlur}
                          />
                        )}
                      </form.Field>
                    ) : null}
                    <form.Field name="reason">
                      {(field) => (
                        <DepartureNoteField
                          value={field.state.value}
                          isValid={field.state.meta.isValid}
                          errors={field.state.meta.errors}
                          onChange={field.handleChange}
                          onBlur={field.handleBlur}
                        />
                      )}
                    </form.Field>
                  </FieldGroup>
                  {error ? (
                    <Alert variant="destructive">
                      <AlertDescription>{error}</AlertDescription>
                    </Alert>
                  ) : null}
                </div>
                <SheetFooter className="shrink-0 border-t border-border/60 p-5 sm:flex-row sm:justify-end sm:p-6">
                  <Button
                    type="button"
                    variant="outline"
                    depth="raised"
                    className="w-full sm:w-auto"
                    onClick={onClose}
                    disabled={pending}
                  >
                    გაუქმება
                  </Button>
                  <Button
                    type="submit"
                    depth="raised"
                    className="w-full sm:w-auto"
                    variant={future ? 'default' : 'destructive'}
                    disabled={pending}
                    aria-busy={pending}
                  >
                    {pending ? (
                      <Spinner aria-hidden="true" />
                    ) : (
                      <IconDoorExit
                        data-icon="inline-start"
                        aria-hidden="true"
                      />
                    )}
                    {future ? 'დასრულების დაგეგმვა' : 'დასაქმების დასრულება'}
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

/** Converts the validated form choice into the server contract; month multiples are priced on the server. */
function departureCompensation(
  mode: CompensationMode,
  amount: string,
): DepartureCompensation | null {
  if (mode === 'none') return null
  if (mode === 'manual')
    return { kind: 'manual', amountMinor: salaryToMinor(amount) }
  return { kind: 'months', months: compensationMonths[mode] }
}
