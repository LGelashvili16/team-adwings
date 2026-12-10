import { Fragment } from 'react'
import { cn } from 'cn'
import { formatSalary } from '#/features/payroll/salary.presentation'
import type { ScopedAdjustments } from '../review-sheet.adjustments'

type CompositionPart = {
  key: string
  label: string
  amountMinor: number
  /** Fines reduce the total; everything else adds to it. */
  sign: '+' | '-' | null
}

/**
 * Spells out the headline total as attendance pay plus bonuses and premiums minus fines, so a
 * reviewer sees exactly what the manual lines changed. Kinds without lines are left out.
 */
export function TotalComposition({
  earnedMinor,
  adjustments,
}: {
  earnedMinor: number
  adjustments: ScopedAdjustments
}) {
  const parts: CompositionPart[] = [
    { key: 'earned', label: 'დასწრებით', amountMinor: earnedMinor, sign: null },
    {
      key: 'bonus',
      label: 'ბონუსები',
      amountMinor: adjustments.bonusMinor,
      sign: '+',
    },
    {
      key: 'premium',
      label: 'პრემიები',
      amountMinor: adjustments.premiumMinor,
      sign: '+',
    },
    {
      key: 'fine',
      label: 'ჯარიმები',
      amountMinor: adjustments.fineMinor,
      sign: '-',
    },
  ].filter(
    (part): part is CompositionPart =>
      part.sign === null || part.amountMinor > 0,
  )

  // Only compensation lines in scope: nothing changes the total, so there is nothing to spell out.
  if (parts.length === 1) return null

  return (
    <div
      role="group"
      aria-label="ჯამის შემადგენლობა"
      className="flex flex-wrap items-center gap-1.5 tabular-nums"
    >
      {parts.map((part) => (
        <Fragment key={part.key}>
          {part.sign ? (
            <span
              className="text-label text-muted-foreground"
              aria-hidden="true"
            >
              {part.sign}
            </span>
          ) : null}
          <span className="inline-flex items-baseline gap-1.5 rounded-lg border bg-card px-2 py-1">
            <span className="text-caption">
              {part.sign === '-' ? (
                <span className="sr-only">გამოკლებული </span>
              ) : null}
              {part.label}
            </span>
            <span
              className={cn(
                'text-caption font-semibold text-foreground',
                part.sign === '-' && 'text-badge-red-foreground',
              )}
            >
              {formatSalary({ amountMinor: part.amountMinor })}
            </span>
          </span>
        </Fragment>
      ))}
    </div>
  )
}
