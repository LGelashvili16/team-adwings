import { Link } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import {
  IconArrowUpRight,
  IconInfoCircle,
  IconRefresh,
  IconWallet,
} from '@tabler/icons-react'
import { Alert, AlertDescription } from '#/components/ui/alert'
import { Badge } from '#/components/ui/badge'
import { Button } from '#/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '#/components/ui/card'
import { Skeleton } from '#/components/ui/skeleton'
import { Spinner } from '#/components/ui/spinner'
import { formatGeorgianMonth } from '#/lib/date-format'
import { myLivePayrollQuery } from '#/features/payroll/attendance-payroll.queries'
import { formatSalary } from '#/features/payroll/salary.presentation'
import { myLivePayrollBadges } from '#/features/payroll/my-live-payroll.presentation'
import { SalaryMonthBreakdown } from './salary-month-breakdown'

// The current company month, whole: the same figures as the first view on /payroll.
const currentMonth = { period: 'all' } as const

/**
 * The employee's earned salary for the current month, live: salary, bonuses, premiums and fines
 * as they are recorded, with no approval step. It is preliminary until the month ends and nothing
 * waits for review, and it is never a payment record.
 */
export function DashboardSalaryWidget({ actorId }: { actorId: string }) {
  const query = useQuery(myLivePayrollQuery(actorId, currentMonth))
  const view = query.data?.ok ? query.data.value : null
  const badges = view ? myLivePayrollBadges(view) : []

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
              <Skeleton className="h-5 w-36 rounded-md" />
              <Skeleton className="h-9 w-40 rounded-lg" />
              <Skeleton className="h-4 w-32 rounded-md" />
            </div>
            <Skeleton className="h-16 w-full rounded-xl" aria-hidden="true" />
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
        ) : view.employment === 'not_employed' ? (
          <p className="flex items-start gap-2 text-sm text-muted-foreground">
            <IconInfoCircle
              className="mt-0.5 size-icon-sm shrink-0"
              aria-hidden="true"
            />
            {formatGeorgianMonth(view.month)}: ამ თვეში დასაქმების პერიოდი არ
            გაქვთ.
          </p>
        ) : (
          <>
            <div className="flex flex-col gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs font-medium text-muted-foreground">
                  <time dateTime={view.month}>
                    {formatGeorgianMonth(view.month)}
                  </time>
                </span>
                {badges.map((badge) => (
                  <Badge key={badge.label} variant={badge.variant}>
                    {badge.label}
                  </Badge>
                ))}
              </div>
              {/* The same Georgian amount format as /payroll, so the card and the page match. */}
              <div className="flex flex-col gap-0.5">
                <span className="text-3xl font-semibold tracking-tight tabular-nums md:text-4xl">
                  {view.totalMinor === null
                    ? '-'
                    : formatSalary({ amountMinor: view.totalMinor })}
                </span>
                <span className="text-caption">
                  {view.totalMinor === null
                    ? 'ჯამი ჯერ ვერ გამოითვლება'
                    : view.final
                      ? 'თვის ჯამი'
                      : 'გამომუშავებული ამ დრომდე'}
                </span>
              </div>
            </div>
            <SalaryMonthBreakdown
              salaryMinor={view.salaryMinor}
              bonusMinor={
                view.adjustments.bonusMinor + view.attendanceBonusMinor
              }
              premiumMinor={view.adjustments.premiumMinor}
              fineMinor={view.adjustments.fineMinor}
            />
          </>
        )}
      </CardContent>
    </Card>
  )
}
