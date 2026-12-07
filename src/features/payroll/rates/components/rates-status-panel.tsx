import { IconCalendarClock, IconListCheck } from '@tabler/icons-react'
import { Badge } from '#/components/ui/badge'
import { formatGeorgianMonth } from '#/lib/date-format'
import { startsFromLabel } from '../payroll-rates.presentation'
import { CancelRateChangeDialog } from './cancel-rate-change-dialog'
import { RateRulesSummary } from './rate-rules-summary'
import { RulesCard } from './rules-card'
import type { PayrollRatesView } from '../payroll-rates.types'

/** What applies now and what is already scheduled, beside the editor. */
export function RatesStatusPanel({
  actorId,
  view,
}: {
  actorId: string
  view: PayrollRatesView
}) {
  const { current } = view
  return (
    <div className="flex min-w-0 flex-col gap-group-gap">
      <RulesCard
        icon={IconListCheck}
        title="მიმდინარე წესები"
        contentClassName="flex flex-col gap-3 px-5 py-4"
      >
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="green">
            {formatGeorgianMonth(view.currentMonth)}
          </Badge>
          {current.effectiveMonth ? (
            <span className="text-caption text-muted-foreground">
              {startsFromLabel(current.effectiveMonth)}
            </span>
          ) : (
            <Badge variant="secondary">საწყისი წესები</Badge>
          )}
          {current.cancellable && current.version !== null ? (
            <CancelRateChangeDialog
              actorId={actorId}
              version={current.version}
              effectiveMonth={view.currentMonth}
              expectedVersion={view.latestVersion}
            />
          ) : null}
        </div>
        <RateRulesSummary rules={current.rules} />
      </RulesCard>
      {view.scheduled.length > 0 ? (
        <RulesCard
          icon={IconCalendarClock}
          title="დაგეგმილი ცვლილებები"
          contentClassName="flex flex-col divide-y"
        >
          {view.scheduled.map((change) => (
            <section
              key={change.version}
              aria-label={startsFromLabel(change.effectiveMonth)}
              className="flex flex-col gap-2 px-5 py-4"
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
              <RateRulesSummary rules={change.rules} />
            </section>
          ))}
        </RulesCard>
      ) : null}
    </div>
  )
}
