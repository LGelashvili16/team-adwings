import { useForm } from '@tanstack/react-form'
import { IconChecks } from '@tabler/icons-react'
import { Alert, AlertDescription } from '#/components/ui/alert'
import { Button } from '#/components/ui/button'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '#/components/ui/dialog'
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
  FieldTitle,
} from '#/components/ui/field'
import { RadioGroup, RadioGroupItem } from '#/components/ui/radio-group'
import { Spinner } from '#/components/ui/spinner'
import { Textarea } from '#/components/ui/textarea'
import { bulkDecisionFormSchema } from '#/features/payroll/attendance-payroll.schemas'
import { bulkDecisionAction } from '#/features/payroll/attendance-payroll/decision-actions.rules'
import type { BulkDecisionChoice } from '#/features/payroll/attendance-payroll/decision-actions.rules'
import { formatGeorgianWeekdayDate } from '#/features/payroll/attendance-payroll.calendar'
import { decisionActionLabel } from '../decision-form/decision-actions'
import type { ReviewDecisionTarget } from '../hooks/use-attendance-payroll-decision'
import { useBulkAttendancePayrollDecision } from '../hooks/use-bulk-attendance-payroll-decision'
import type { ReviewReasonGroup } from '../review-sheet.reasons'

const choiceDescriptions: Record<BulkDecisionChoice, string> = {
  confirm: 'თითოეული ჩანაწერი დარჩება ისე, როგორც გამოითვალა.',
  decline: 'ჩანაწერების თანხა ხელფასში არ ჩაითვლება.',
}

/**
 * Decides every listed item of one reason group with one choice and one reason. Opened from
 * the group's row; the sheet behind it cannot close while the batch saves.
 */
export function BulkDecisionDialog({
  open,
  group,
  target,
  busy,
  onClose,
  onPendingChange,
}: {
  open: boolean
  /** The group being decided; kept after closing so the content stays through the exit transition. */
  group: ReviewReasonGroup | null
  target: ReviewDecisionTarget
  /** True while a decision saves; the dialog stays open until it settles. */
  busy: boolean
  onClose: () => void
  onPendingChange: (pending: boolean) => void
}) {
  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen && !busy) onClose()
      }}
    >
      {/* Opened above the review sheet, so it asks for its own backdrop. */}
      <DialogContent
        forceBackdrop
        className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-lg"
      >
        {group ? (
          <BulkDecisionForm
            // A new group starts a new batch with fresh request IDs.
            key={group.key}
            group={group}
            target={target}
            onSaved={onClose}
            onPendingChange={onPendingChange}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  )
}

function BulkDecisionForm({
  group,
  target,
  onSaved,
  onPendingChange,
}: {
  group: ReviewReasonGroup
  target: ReviewDecisionTarget
  onSaved: () => void
  onPendingChange: (pending: boolean) => void
}) {
  const { saveBulkDecision, error, isSaving } =
    useBulkAttendancePayrollDecision({ target, onSaved, onPendingChange })
  const firstChoice = group.choices[0]?.choice ?? 'confirm'
  const itemsFor = (choice: BulkDecisionChoice) =>
    group.choices.find((option) => option.choice === choice)?.items ?? []
  // Items of one group share their kind, so the first one names the action every item records.
  const labelFor = (choice: BulkDecisionChoice) => {
    const sample = itemsFor(choice).at(0)
    const action = sample ? bulkDecisionAction(sample, choice) : null
    return sample && action ? decisionActionLabel(sample, action) : ''
  }

  const defaultValues: { choice: BulkDecisionChoice; reason: string } = {
    choice: firstChoice,
    reason: '',
  }
  const form = useForm({
    defaultValues,
    validators: { onSubmit: bulkDecisionFormSchema },
    onSubmit: ({ value }) =>
      saveBulkDecision({
        choice: value.choice,
        reason: value.reason.trim(),
        items: itemsFor(value.choice),
      }),
  })

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault()
        void form.handleSubmit()
      }}
      className="flex flex-col gap-4"
    >
      <DialogHeader>
        <DialogTitle>ერთად გადაწყვეტა</DialogTitle>
        <DialogDescription>
          {group.kindLabel}
          {group.reasonLabels.length > 0
            ? `: ${group.reasonLabels.join(', ')}`
            : ''}
        </DialogDescription>
      </DialogHeader>

      {error ? (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}

      <fieldset disabled={isSaving} className="flex min-w-0 flex-col gap-4">
        <FieldGroup className="gap-4">
          <form.Field name="choice">
            {(field) => (
              <FieldSet>
                <FieldLegend variant="label">გადაწყვეტილება</FieldLegend>
                <RadioGroup
                  value={field.state.value}
                  onValueChange={(next) => {
                    const option = group.choices.find(
                      (candidate) => candidate.choice === next,
                    )
                    if (option) field.handleChange(option.choice)
                  }}
                  className={
                    group.choices.length > 1
                      ? 'grid-cols-1 sm:grid-cols-2'
                      : 'grid-cols-1'
                  }
                >
                  {group.choices.map((option) => {
                    const id = `bulk-choice-${option.choice}`
                    return (
                      <FieldLabel key={option.choice} htmlFor={id}>
                        <Field orientation="horizontal" className="h-full">
                          <FieldContent className="gap-1">
                            <FieldTitle>
                              {labelFor(option.choice)} · {option.items.length}
                            </FieldTitle>
                            <FieldDescription className="text-xs">
                              {choiceDescriptions[option.choice]}
                            </FieldDescription>
                          </FieldContent>
                          <RadioGroupItem value={option.choice} id={id} />
                        </Field>
                      </FieldLabel>
                    )
                  })}
                </RadioGroup>
              </FieldSet>
            )}
          </form.Field>

          <form.Subscribe selector={(state) => state.values.choice}>
            {(choice) => (
              <BulkDecisionDays
                dates={itemsFor(choice).map((item) => item.date)}
                skipped={group.items.length - itemsFor(choice).length}
              />
            )}
          </form.Subscribe>

          <form.Field name="reason">
            {(field) => (
              <Field data-invalid={!field.state.meta.isValid}>
                <FieldLabel htmlFor="bulk-decision-reason">
                  მიზეზი <span aria-hidden="true">*</span>
                </FieldLabel>
                <Textarea
                  id="bulk-decision-reason"
                  className="min-h-16"
                  maxLength={500}
                  required
                  aria-required="true"
                  value={field.state.value}
                  onBlur={field.handleBlur}
                  onChange={(event) => field.handleChange(event.target.value)}
                  aria-invalid={!field.state.meta.isValid}
                />
                <FieldDescription className="text-xs">
                  მიზეზი თითოეული ჩანაწერის ისტორიაში ჩაიწერება.
                </FieldDescription>
                <FieldError errors={field.state.meta.errors} />
              </Field>
            )}
          </form.Field>
        </FieldGroup>

        <DialogFooter>
          <DialogClose
            render={<Button type="button" variant="outline" depth="raised" />}
          >
            გაუქმება
          </DialogClose>
          <form.Subscribe selector={(state) => state.values.choice}>
            {(choice) => (
              <Button type="submit" disabled={isSaving} aria-busy={isSaving}>
                {isSaving ? (
                  <Spinner />
                ) : (
                  <IconChecks data-icon="inline-start" aria-hidden="true" />
                )}
                {itemsFor(choice).length} ჩანაწერის შენახვა
              </Button>
            )}
          </form.Subscribe>
        </DialogFooter>
      </fieldset>
    </form>
  )
}

/** The days the choice will decide, so the reviewer sees exactly what changes. */
function BulkDecisionDays({
  dates,
  skipped,
}: {
  dates: readonly string[]
  skipped: number
}) {
  return (
    <div className="flex flex-col gap-2">
      <p className="text-label">დღეები</p>
      <ul className="flex max-h-32 flex-wrap gap-1.5 overflow-y-auto">
        {dates.map((date, index) => (
          <li
            key={`${date}:${index}`}
            className="text-caption rounded-full border bg-muted/40 px-2 py-0.5 text-foreground"
          >
            {formatGeorgianWeekdayDate(date)}
          </li>
        ))}
      </ul>
      {skipped > 0 ? (
        <p className="text-caption">
          {skipped} ჩანაწერს ცალკე გადაწყვეტილება სჭირდება და აქ არ შედის.
        </p>
      ) : null}
    </div>
  )
}
