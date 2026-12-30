import { Alert, AlertDescription } from '#/components/ui/alert'
import { Badge } from '#/components/ui/badge'
import type { FixedProrationSegment } from '#/features/payroll/attendance-payroll.types'
import { formatSalary } from '#/features/payroll/salary.presentation'

const money = (amountMinor: number) => formatSalary({ amountMinor })

/** Explains how a month that switched between fixed and hourly pay was prorated. */
export function MixedSalaryNotice({
  prorationComplete,
  segments,
  combinedBaseMinor,
}: {
  /** False when schedule gaps prevent automatic fixed-salary proration. */
  prorationComplete: boolean
  segments: readonly FixedProrationSegment[]
  /** Prorated fixed part plus calculated hourly earnings. */
  combinedBaseMinor: number
}) {
  return (
    <section className="flex flex-col gap-2.5 rounded-xl border bg-card p-4 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-medium">
          თვეში ტარიფის ცვლილება (ფიქსირებული + საათობრივი)
        </h3>
        {prorationComplete ? (
          <Badge variant="green">ავტომატურად გამოთვლილი</Badge>
        ) : (
          <Badge variant="yellow">საჭიროებს დადასტურებას</Badge>
        )}
      </div>
      {prorationComplete ? (
        <div className="flex flex-col gap-2">
          {segments.map((segment) => (
            <ProrationSegmentRow
              key={`${segment.version}-${segment.startDate}`}
              segment={segment}
            />
          ))}
          <div className="flex items-center justify-between gap-2 border-t pt-2 text-sm font-semibold tabular-nums">
            <span>ჯამური საბაზო ხელფასი</span>
            <span>{money(combinedBaseMinor)}</span>
          </div>
        </div>
      ) : (
        <Alert variant="warning" role="status">
          <AlertDescription>
            სამუშაო განრიგში არსებული ხარვეზის გამო პროპორციული ფიქსირებული
            ნაწილი ავტომატურად ვერ გამოითვალა.
          </AlertDescription>
        </Alert>
      )}
    </section>
  )
}

function ProrationSegmentRow({ segment }: { segment: FixedProrationSegment }) {
  return (
    <div className="flex flex-col gap-1 rounded-lg bg-muted/40 px-3 py-2 text-xs tabular-nums">
      <div className="flex flex-wrap items-center justify-between gap-2 font-medium text-foreground">
        <span>
          ფიქსირებული პერიოდი: {segment.startDate} - {segment.endDate}
        </span>
        <span>{money(segment.amountMinor)}</span>
      </div>
      <span className="text-muted-foreground">
        ფორმულა: ({money(segment.monthlySalaryMinor)} ÷{' '}
        {segment.totalWorkingDays} სამუშაო დღე) × {segment.coveredWorkingDays}{' '}
        დღე = {money(segment.amountMinor)}
      </span>
      {segment.unpaidLeaveDays > 0 ? (
        <span className="text-muted-foreground">
          უხელფასო Day off ან შვებულება: {segment.unpaidLeaveDays} სამუშაო დღე
          არ ანაზღაურდება.
        </span>
      ) : null}
    </div>
  )
}
