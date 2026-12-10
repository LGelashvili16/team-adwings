import { IconArrowRight, IconListCheck } from '@tabler/icons-react'
import { Badge } from '#/components/ui/badge'
import { formatGeorgianMonth } from '#/lib/date-format'
import { rateDifferences, startsFromLabel } from '../payroll-rates.presentation'
import { CancelRateChangeDialog } from './cancel-rate-change-dialog'
import { RateRulesMatrix } from './rate-rules-matrix'
import { RulesCard } from './rules-card'
import type { RateDifference } from '../payroll-rates.presentation'
import type { PayrollRatesView } from '../payroll-rates.types'

/**
 * What applies now and what is already scheduled. Editors see the full rules in the form below,
 * so for them this card stays a compact status. Scheduled changes are shown as differences from
 * the rules before them instead of repeating every value.
 */
export function RatesOverviewCard({
  actorId,
  view,
}: {
  actorId: string
  view: PayrollRatesView
}) {
  const { current } = view
  // Editors with nothing scheduled get a header-only status; the form below holds the values.
  const showScheduled = !view.canEdit || view.scheduled.length > 0
  const body = showScheduled ? (
    <>
      {view.canEdit ? null : (
        <div className="border-b p-5">
          <RateRulesMatrix rules={current.rules} />
        </div>
      )}
      <section
        aria-labelledby="rates-scheduled-title"
        className="flex flex-col gap-3 px-5 py-4"
      >
        <h3 id="rates-scheduled-title" className="text-label">
          დაგეგმილი ცვლილებები
        </h3>
        {view.scheduled.length === 0 ? (
          <p className="text-caption text-muted-foreground">
            დაგეგმილი ცვლილება არ არის.
          </p>
        ) : (
          <ul className="grid gap-3 @3xl:grid-cols-2">
            {view.scheduled.map((change, index) => (
              <li
                key={change.version}
                aria-label={startsFromLabel(change.effectiveMonth)}
                className="flex min-w-0 flex-col gap-2 rounded-xl border bg-muted/20 p-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Badge variant="yellow">
                    {startsFromLabel(change.effectiveMonth)}
                  </Badge>
                  {view.canEdit && change.cancellable ? (
                    <CancelRateChangeDialog
                      actorId={actorId}
                      version={change.version}
                      effectiveMonth={change.effectiveMonth}
                      expectedVersion={view.latestVersion}
                    />
                  ) : null}
                </div>
                <DifferenceList
                  differences={rateDifferences(
                    index === 0
                      ? current.rules
                      : view.scheduled[index - 1].rules,
                    change.rules,
                  )}
                />
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  ) : undefined
  return (
    <RulesCard
      icon={IconListCheck}
      title="მოქმედი წესები"
      description={
        current.effectiveMonth
          ? startsFromLabel(current.effectiveMonth)
          : 'საწყისი წესები'
      }
      action={
        <div className="flex flex-wrap items-center justify-end gap-2">
          <Badge variant="green">
            {formatGeorgianMonth(view.currentMonth)}
          </Badge>
          {view.canEdit && current.cancellable && current.version !== null ? (
            <CancelRateChangeDialog
              actorId={actorId}
              version={current.version}
              effectiveMonth={view.currentMonth}
              expectedVersion={view.latestVersion}
            />
          ) : null}
        </div>
      }
      contentClassName="flex flex-col"
    >
      {body}
    </RulesCard>
  )
}

function DifferenceList({ differences }: { differences: RateDifference[] }) {
  if (differences.length === 0)
    return (
      <p className="text-caption text-muted-foreground">
        მნიშვნელობები წინა წესების იდენტურია.
      </p>
    )
  return (
    <ul className="flex flex-col gap-1">
      {differences.map((difference) => (
        <li
          key={difference.label}
          className="flex flex-wrap items-center justify-between gap-x-3 text-sm"
        >
          <span className="min-w-0 text-muted-foreground">
            {difference.label}
          </span>
          <span className="flex items-center gap-1.5 tabular-nums">
            <span className="text-muted-foreground line-through">
              {difference.before}
            </span>
            <IconArrowRight
              className="size-icon-sm text-muted-foreground"
              aria-label="ახალი მნიშვნელობა"
            />
            <span className="font-medium">{difference.after}</span>
          </span>
        </li>
      ))}
    </ul>
  )
}
