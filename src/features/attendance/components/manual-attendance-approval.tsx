import { IconCircleCheck } from '@tabler/icons-react'
import { Card, CardContent } from '#/components/ui/card'
import { Checkbox } from '#/components/ui/checkbox'
import { Field, FieldDescription, FieldLabel } from '#/components/ui/field'
import { Switch } from '#/components/ui/switch'

/**
 * Approve-on-save choice of HR's manual entry. HR usually verifies the hours before entering
 * them, so approving here saves a second trip to the review list. The overtime choice matches the
 * review form: without it the time outside the schedule is not approved.
 */
export function ManualAttendanceApproval({
  approve,
  approveOutside,
  disabled,
  onApproveChange,
  onApproveOutsideChange,
}: {
  approve: boolean
  approveOutside: boolean
  disabled: boolean
  onApproveChange: (approve: boolean) => void
  onApproveOutsideChange: (approveOutside: boolean) => void
}) {
  return (
    <Card className="gap-0 overflow-hidden rounded-2xl py-0 shadow-card">
      <CardContent className="flex flex-col gap-4 p-4">
        <Field orientation="horizontal">
          <div className="flex min-w-0 flex-1 items-start gap-2.5">
            <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg bg-emerald-500/12 text-emerald-600 dark:text-emerald-400">
              <IconCircleCheck className="size-icon-sm" aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <FieldLabel htmlFor="manual-approve">
                დადასტურება შენახვისას
              </FieldLabel>
              <FieldDescription className="text-caption">
                ჩანაწერი განხილვის სიაში აღარ მოხვდება.
              </FieldDescription>
            </div>
          </div>
          <Switch
            id="manual-approve"
            checked={approve}
            onCheckedChange={onApproveChange}
            disabled={disabled}
          />
        </Field>
        {approve ? (
          <Field
            orientation="horizontal"
            className="border-t border-border/60 pt-4"
          >
            <Checkbox
              id="manual-approve-outside"
              checked={approveOutside}
              onCheckedChange={(value) =>
                onApproveOutsideChange(value === true)
              }
              disabled={disabled}
            />
            <div className="flex flex-col gap-0.5">
              <FieldLabel
                htmlFor="manual-approve-outside"
                className="cursor-pointer"
              >
                ზეგანაკვეთურის დამტკიცება
              </FieldLabel>
              <FieldDescription className="text-caption">
                განრიგის გარეთ ნამუშევარი დროც დამტკიცდება.
              </FieldDescription>
            </div>
          </Field>
        ) : null}
      </CardContent>
    </Card>
  )
}
