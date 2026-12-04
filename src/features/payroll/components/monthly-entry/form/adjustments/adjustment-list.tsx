import { IconPlus } from '@tabler/icons-react'
import { Button } from '#/components/ui/button'
import { Empty, EmptyHeader, EmptyTitle } from '#/components/ui/empty'
import { FieldError } from '#/components/ui/field'
import type { MonthlyEntryFormApi } from '../use-monthly-entry-form'
import { AdjustmentRow } from './adjustment-row'

/** The server accepts at most this many adjustments per month. */
const MAX_ADJUSTMENTS = 20

/** Editable list of the month's bonuses, premiums and fines. */
export function AdjustmentList({
  form,
  isSaving,
}: {
  form: MonthlyEntryFormApi
  isSaving: boolean
}) {
  return (
    <form.Field name="adjustments" mode="array">
      {(field) => (
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-medium">ბონუსები, პრემიები და ჯარიმები</h3>
            <Button
              type="button"
              variant="outline"
              depth="raised"
              size="sm"
              aria-label="ჩანაწერის დამატება"
              disabled={field.state.value.length >= MAX_ADJUSTMENTS || isSaving}
              onClick={() =>
                field.pushValue({ kind: 'bonus', amount: '', reason: '' })
              }
            >
              <IconPlus data-icon="inline-start" aria-hidden="true" />
              დამატება
            </Button>
          </div>
          {!field.state.value.length ? (
            <Empty className="rounded-xl border border-dashed md:p-8">
              <EmptyHeader>
                <EmptyTitle>დამატებითი ჩანაწერები არ არის</EmptyTitle>
              </EmptyHeader>
            </Empty>
          ) : null}
          {field.state.value.map((_, index) => (
            // Rows have no stable id; TanStack Form addresses them by index.
            <AdjustmentRow
              key={index}
              form={form}
              index={index}
              onRemove={() => field.removeValue(index)}
            />
          ))}
          <FieldError errors={field.state.meta.errors} />
        </div>
      )}
    </form.Field>
  )
}
