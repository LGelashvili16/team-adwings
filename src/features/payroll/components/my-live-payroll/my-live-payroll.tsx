import { useId } from 'react'
import { useQuery } from '@tanstack/react-query'
import { IconChartBar, IconInfoCircle } from '@tabler/icons-react'
import { Badge } from '#/components/ui/badge'
import { Skeleton } from '#/components/ui/skeleton'
import { Spinner } from '#/components/ui/spinner'
import { formatGeorgianMonth } from '#/lib/date-format'
import { myLivePayrollQuery } from '../../attendance-payroll.queries'
import {
  myLivePayrollBadges,
  myLivePayrollNote,
} from '../../my-live-payroll.presentation'
import { RulesCard } from '../../rates/components/rules-card'
import { PayrollMonthControl } from '../payroll-month-control'
import { PayrollPeriodTabs } from '../attendance-payroll-review/shared/payroll-period-tabs'
import { PayrollPeriodIcon } from '../attendance-payroll-review/shared/payroll-period-icon'
import { BandMetricGrid } from '../attendance-payroll-review/sheet/summary/band-metric-grid'
import { MyLivePayrollAmounts } from './my-live-payroll-amounts'
import { MyLivePayrollDays } from './my-live-payroll-days'
import type { AttendancePayrollPeriod } from '../../attendance-payroll.types'
import { LoadErrorAlert } from '#/components/common/load-error-alert'

/**
 * The employee's own month as it stands now: salary with hours, bonus, premium and fine totals,
 * the day-part hours (hourly pay only) and the worked days. Shown to every employee and
 * labelled preliminary until the month is over and fully reviewed.
 */
export function MyLivePayroll({
  actorId,
  month,
  period,
  onChange,
}: {
  actorId: string
  month: string | undefined
  period: AttendancePayrollPeriod
  onChange: (next: {
    liveMonth?: string
    livePeriod: AttendancePayrollPeriod
  }) => void
}) {
  const resultsId = useId()
  const query = useQuery(myLivePayrollQuery(actorId, { month, period }))
  const view = query.data?.ok ? query.data.value : null
  const loadingSlice = query.isPlaceholderData

  return (
    <RulesCard
      icon={IconChartBar}
      title="გამომუშავებული ხელფასი"
      contentClassName="flex flex-col gap-section-gap px-5 py-4"
    >
      <div className="flex flex-col gap-control-gap md:flex-row md:items-center md:justify-between">
        <PayrollPeriodTabs
          className="w-full shrink-0 md:w-auto"
          listClassName="w-full gap-0.5 group-data-horizontal/tabs:h-control-md md:w-max"
          triggerClassName="px-2.5 text-xs tabular-nums"
          ariaLabel="ხელფასის პერიოდი"
          idPrefix={resultsId}
          controlsId={resultsId}
          value={period}
          reselectable={false}
          onSelect={(livePeriod) => onChange({ liveMonth: month, livePeriod })}
          renderIcon={(value) =>
            loadingSlice && value === period ? (
              <Spinner className="size-3.5" aria-hidden="true" />
            ) : (
              <PayrollPeriodIcon period={value} />
            )
          }
        />
        {view ? (
          <PayrollMonthControl
            id="my-live-payroll-month"
            month={view.month}
            maxMonth={view.today.slice(0, 7)}
            onChange={(liveMonth) =>
              onChange({
                // The current month stays implicit so the link keeps following the calendar.
                liveMonth:
                  liveMonth === view.today.slice(0, 7) ? undefined : liveMonth,
                livePeriod: period,
              })
            }
          />
        ) : null}
      </div>

      <div
        id={resultsId}
        aria-busy={query.isFetching}
        className="flex flex-col gap-section-gap"
      >
        {query.isPending ? (
          <div role="status" aria-label="ხელფასი იტვირთება">
            <div aria-hidden="true" className="flex flex-col gap-group-gap">
              <Skeleton className="h-6 w-48 rounded-full" />
              <Skeleton className="h-10 w-56 rounded-xl" />
              <div className="grid grid-cols-1 gap-control-gap sm:grid-cols-2 xl:grid-cols-4">
                {[0, 1, 2, 3].map((index) => (
                  <Skeleton key={index} className="h-24 rounded-xl" />
                ))}
              </div>
              <Skeleton className="h-24 rounded-xl" />
            </div>
          </div>
        ) : !view ? (
          <LoadErrorAlert
            onRetry={() => query.refetch()}
            retrying={query.isFetching}
          >
            {query.data && !query.data.ok
              ? query.data.message
              : 'ხელფასი ვერ ჩაიტვირთა. განაახლეთ გვერდი.'}
          </LoadErrorAlert>
        ) : (
          <>
            <div className="flex flex-col gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-semibold">
                  {formatGeorgianMonth(view.month)}
                </span>
                {myLivePayrollBadges(view).map((badge) => (
                  <Badge key={badge.label} variant={badge.variant}>
                    {badge.label}
                  </Badge>
                ))}
              </div>
              <p className="flex items-start gap-2 text-caption text-muted-foreground">
                <IconInfoCircle
                  className="mt-0.5 size-icon-sm shrink-0"
                  aria-hidden="true"
                />
                {myLivePayrollNote(view)}
              </p>
              {view.unpaidLeaveDays > 0 ? (
                <p className="flex items-start gap-2 text-caption text-muted-foreground">
                  <IconInfoCircle
                    className="mt-0.5 size-icon-sm shrink-0"
                    aria-hidden="true"
                  />
                  უხელფასო Day off ან შვებულება: {view.unpaidLeaveDays} სამუშაო
                  დღე. ფიქსირებული ხელფასი ამ დღეების შესაბამისად შემცირდა.
                </p>
              ) : null}
            </div>
            <MyLivePayrollAmounts view={view} />
            {/* A fixed salary has no evening or night premium, so band tiles would show hours
                beside 0 GEL premiums and read as unpaid money. Fixed pay shows only its amounts. */}
            {view.salaryKind === 'monthly' ? null : (
              <section
                aria-labelledby={`${resultsId}-bands`}
                className="flex flex-col gap-control-gap"
              >
                <h3 id={`${resultsId}-bands`} className="text-sm font-semibold">
                  სამუშაო დრო დღის მონაკვეთების მიხედვით
                </h3>
                <BandMetricGrid
                  breakdown={view.breakdown}
                  gpsVisits={[]}
                  rates={view.rates}
                  hasSalary={view.salaryKind !== null}
                  restDayPercent={view.rates.hourlyRestDayPercent}
                />
              </section>
            )}
            <MyLivePayrollDays view={view} />
          </>
        )}
      </div>
    </RulesCard>
  )
}
