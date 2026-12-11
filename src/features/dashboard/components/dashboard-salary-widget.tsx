import { Link } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import {
  IconArrowUpRight,
  IconRefresh,
  IconTrendingDown,
  IconTrendingUp,
  IconWallet,
} from '@tabler/icons-react'
import { Alert, AlertDescription } from '#/components/ui/alert'
import { Badge } from '#/components/ui/badge'
import { Button } from '#/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '#/components/ui/card'
import { Skeleton } from '#/components/ui/skeleton'
import { Spinner } from '#/components/ui/spinner'
import { ChartStatFlow } from '#/components/charts/chart-stat-flow'
import { formatGeorgianDate, formatGeorgianMonth } from '#/lib/date-format'
import { mySalaryQuery } from '#/features/payroll/salary.queries'
import {
  formatSalary,
  salaryBasisLabels,
} from '#/features/payroll/salary.presentation'
import {
  buildSalaryAdjustmentSummary,
  buildSalaryPayoutTrend,
} from '../dashboard-widgets.rules'
import { SalaryPayoutChart, SalaryPayoutEmpty } from './salary-payout-chart'
import { SalaryStatementBreakdown } from './salary-statement-breakdown'

const salarySearch = { page: 1, statementPage: 1 } as const
const currencyFormat = {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
} as const

/** Month-over-month change of the latest payout, with a Georgian decimal comma. */
function PayoutChangeBadge({ changePercent }: { changePercent: number }) {
  const rising = changePercent > 0
  const flat = changePercent === 0
  const Icon = rising ? IconTrendingUp : IconTrendingDown
  const text = `${rising ? '+' : flat ? '' : '-'}${String(Math.abs(changePercent)).replace('.', ',')}%`
  return (
    <Badge
      variant={flat ? 'secondary' : rising ? 'green' : 'red'}
      className="shrink-0 tabular-nums"
    >
      {flat ? null : <Icon data-icon="inline-start" aria-hidden="true" />}
      <span aria-hidden="true">{text}</span>
      <span className="sr-only">წინა თვესთან შედარებით {text}</span>
    </Badge>
  )
}

export function DashboardSalaryWidget({ actorId }: { actorId: string }) {
  const query = useQuery(mySalaryQuery(actorId, salarySearch))
  const view = query.data?.ok ? query.data.value : null
  const latest = view?.statements.records[0] ?? null
  const summary = latest ? buildSalaryAdjustmentSummary(latest) : null
  const trend = view ? buildSalaryPayoutTrend(view.statements.records) : null

  return (
    <Card
      size="sm"
      className="@container/salary h-full rounded-2xl bg-gradient-to-br from-badge-green/10 via-card to-card"
    >
      <CardHeader>
        <div className="flex items-center justify-between gap-control-gap">
          <CardTitle className="text-card-title flex min-w-0 items-center gap-control-gap">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-badge-green text-badge-green-foreground md:size-9 md:rounded-xl">
              <IconWallet
                className="size-icon-md md:size-icon-lg"
                aria-hidden="true"
              />
            </span>
            <span className="truncate">ხელფასი</span>
          </CardTitle>
          <div className="flex shrink-0 items-center gap-1.5">
            <Link
              to="/payroll"
              aria-label="ხელფასის გვერდზე გადასვლა"
              className="inline-flex size-control-sm shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted/70 hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
            >
              <IconArrowUpRight className="size-icon-md" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col justify-between gap-3">
        {query.isPending ? (
          <div
            role="status"
            aria-busy="true"
            aria-label="ხელფასი იტვირთება"
            className="flex flex-1 flex-col justify-between gap-3"
          >
            <div className="flex flex-col gap-2" aria-hidden="true">
              <Skeleton className="h-9 w-40 rounded-lg" />
              <Skeleton className="h-4 w-32 rounded-md" />
            </div>
            <div className="flex flex-col gap-3" aria-hidden="true">
              <Skeleton className="h-4 w-full rounded-md" />
              <Skeleton className="h-24 w-full rounded-xl" />
              <Skeleton className="h-14 w-full rounded-xl" />
            </div>
          </div>
        ) : query.isError || !view ? (
          <div className="flex flex-col items-start gap-3">
            <Alert variant="destructive">
              <AlertDescription>
                {query.data && !query.data.ok
                  ? query.data.message
                  : 'ხელფასის მონაცემები ვერ ჩაიტვირთა.'}
              </AlertDescription>
            </Alert>
            <Button
              variant="outline"
              size="sm"
              depth="raised"
              disabled={query.isFetching}
              aria-busy={query.isFetching}
              onClick={() => void query.refetch()}
            >
              {query.isFetching ? (
                <Spinner data-icon="inline-start" aria-hidden="true" />
              ) : (
                <IconRefresh data-icon="inline-start" aria-hidden="true" />
              )}
              ხელახლა ცდა
            </Button>
          </div>
        ) : (
          <>
            <div className="flex flex-col">
              {view.employee.current ? (
                <ChartStatFlow
                  value={view.employee.current.amountMinor / 100}
                  formatOptions={currencyFormat}
                  suffix=" ₾"
                  label={`${view.employee.current.kind === 'monthly' ? 'მოქმედი ხელფასი · თვეში' : 'საათობრივი განაკვეთი'} · ${salaryBasisLabels[view.employee.current.amountBasis]}`}
                  valueClassName="text-3xl font-semibold tracking-tight md:text-4xl"
                />
              ) : (
                <div className="flex flex-col items-start gap-1.5">
                  <Badge variant="yellow">ხელფასი არ არის განსაზღვრული</Badge>
                  <p className="text-xs text-muted-foreground">
                    მოქმედი შეთანხმება ჯერ არ არის დაფიქსირებული.
                  </p>
                </div>
              )}
              {view.employee.next ? (
                <p className="mt-2 flex flex-wrap items-center gap-x-1.5 text-xs text-muted-foreground">
                  <span>შემდეგი ცვლილება</span>
                  <strong className="font-semibold whitespace-nowrap text-foreground tabular-nums">
                    {formatSalary(view.employee.next)}
                  </strong>
                  <span aria-hidden="true">·</span>
                  <span className="whitespace-nowrap">
                    {formatGeorgianDate(view.employee.next.effectiveFrom)}
                  </span>
                </p>
              ) : null}
            </div>

            {summary && trend ? (
              <div className="flex min-h-0 flex-1 flex-col gap-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <span className="text-xs text-muted-foreground">
                      ბოლო გაცემა ·{' '}
                      <time dateTime={summary.month}>
                        {formatGeorgianMonth(summary.month)}
                      </time>
                    </span>
                    <strong className="text-sm font-semibold whitespace-nowrap text-foreground tabular-nums">
                      {formatSalary({ amountMinor: summary.totalMinor })}
                    </strong>
                  </div>
                  {trend.changePercent !== null ? (
                    <PayoutChangeBadge changePercent={trend.changePercent} />
                  ) : null}
                </div>
                {/* One bar carries no trend, so the chart appears from the second statement on. */}
                {trend.months.length > 1 ? (
                  <SalaryPayoutChart trend={trend} />
                ) : null}
                <SalaryStatementBreakdown summary={summary} />
              </div>
            ) : (
              <SalaryPayoutEmpty />
            )}
          </>
        )}
      </CardContent>
    </Card>
  )
}
