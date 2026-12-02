import { Link } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { motion, useReducedMotion } from 'motion/react'
import {
  IconAlertTriangle,
  IconArrowUpRight,
  IconGift,
  IconRefresh,
  IconWallet,
} from '@tabler/icons-react'
import { Alert, AlertDescription } from '#/components/ui/alert'
import { Badge } from '#/components/ui/badge'
import { Button } from '#/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '#/components/ui/card'
import { Skeleton } from '#/components/ui/skeleton'
import { Spinner } from '#/components/ui/spinner'
import { ChartStatFlow } from '#/components/charts/chart-stat-flow'
import { formatGeorgianMonth } from '#/lib/date-format'
import { cn } from '#/lib/utils'
import { mySalaryQuery } from '#/features/payroll/salary.queries'
import {
  formatSalary,
  salaryBasisLabels,
} from '#/features/payroll/salary.presentation'
import { buildSalaryAdjustmentSummary } from '../dashboard-widgets.rules'

const barEase = [0.23, 1, 0.32, 1] as const
const salarySearch = { page: 1, statementPage: 1 } as const
const currencyFormat = {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
} as const

export function DashboardSalaryWidget({ actorId }: { actorId: string }) {
  const query = useQuery(mySalaryQuery(actorId, salarySearch))
  const reducedMotion = useReducedMotion()
  const view = query.data?.ok ? query.data.value : null
  const latest = view?.statements.records[0] ?? null
  const summary = latest ? buildSalaryAdjustmentSummary(latest) : null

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
            {summary ? (
              <Badge variant="secondary" className="text-xs font-normal">
                <time dateTime={summary.month}>
                  {formatGeorgianMonth(summary.month)}
                </time>
              </Badge>
            ) : null}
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
            <div className="grid grid-cols-2 gap-3" aria-hidden="true">
              <Skeleton className="h-20 rounded-xl" />
              <Skeleton className="h-20 rounded-xl" />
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
                  valueClassName="text-2xl font-semibold tracking-tight md:text-3xl"
                />
              ) : (
                <div className="flex flex-col items-start gap-1.5">
                  <Badge variant="yellow">ხელფასი არ არის განსაზღვრული</Badge>
                  <p className="text-xs text-muted-foreground">
                    მოქმედი შეთანხმება ჯერ არ არის დაფიქსირებული.
                  </p>
                </div>
              )}
            </div>

            {summary ? (
              <div className="flex flex-col gap-3">
                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="text-muted-foreground">ბოლო გაცემა</span>
                    <strong className="font-semibold text-foreground tabular-nums">
                      {formatSalary({ amountMinor: summary.totalMinor })}
                    </strong>
                  </div>
                  <div
                    role="img"
                    aria-label={`უწყისის განაწილება: საბაზო ${formatSalary({ amountMinor: summary.baseMinor })}, ბონუსი და პრემია ${formatSalary({ amountMinor: summary.rewardsMinor })}, ჯარიმა ${formatSalary({ amountMinor: summary.fineMinor })}`}
                    className="flex h-2 w-full gap-0.5 overflow-hidden rounded-full bg-muted/60"
                  >
                    {summary.baseRatio > 0 ? (
                      <motion.div
                        initial={{ scaleX: reducedMotion ? 1 : 0 }}
                        animate={{ scaleX: 1 }}
                        transition={{
                          duration: reducedMotion ? 0 : 0.28,
                          ease: barEase,
                        }}
                        style={{
                          width: `${summary.baseRatio * 100}%`,
                          transformOrigin: 'left center',
                        }}
                        className="h-full rounded-full bg-primary/45"
                      />
                    ) : null}
                    {summary.rewardsRatio > 0 ? (
                      <motion.div
                        initial={{ scaleX: reducedMotion ? 1 : 0 }}
                        animate={{ scaleX: 1 }}
                        transition={{
                          duration: reducedMotion ? 0 : 0.28,
                          delay: reducedMotion ? 0 : 0.05,
                          ease: barEase,
                        }}
                        style={{
                          width: `${summary.rewardsRatio * 100}%`,
                          transformOrigin: 'left center',
                        }}
                        className="h-full rounded-full bg-badge-green-foreground"
                      />
                    ) : null}
                    {summary.fineRatio > 0 ? (
                      <motion.div
                        initial={{ scaleX: reducedMotion ? 1 : 0 }}
                        animate={{ scaleX: 1 }}
                        transition={{
                          duration: reducedMotion ? 0 : 0.28,
                          delay: reducedMotion ? 0 : 0.1,
                          ease: barEase,
                        }}
                        style={{
                          width: `${summary.fineRatio * 100}%`,
                          transformOrigin: 'left center',
                        }}
                        className="h-full rounded-full bg-badge-red-foreground"
                      />
                    ) : null}
                  </div>
                </div>

                <dl className="grid grid-cols-2 gap-3">
                  <div
                    className={cn(
                      'flex min-w-0 flex-col gap-1.5 rounded-xl border p-3',
                      summary.rewardsMinor > 0
                        ? 'border-badge-green-foreground/15 bg-badge-green/20'
                        : 'border-border/60 bg-card/40',
                    )}
                  >
                    <dt className="flex items-center gap-1.5 text-xs text-muted-foreground">
                      <IconGift
                        className={cn(
                          'size-icon-sm shrink-0',
                          summary.rewardsMinor > 0 &&
                            'text-badge-green-foreground',
                        )}
                        aria-hidden="true"
                      />
                      <span className="truncate">
                        {summary.bonusMinor > 0 && summary.premiumMinor > 0
                          ? 'ბონუსი / პრემია'
                          : summary.premiumMinor > 0
                            ? 'პრემია'
                            : 'ბონუსი'}
                      </span>
                    </dt>
                    <dd
                      className={cn(
                        'text-base leading-tight font-semibold whitespace-nowrap tabular-nums md:text-lg',
                        summary.rewardsMinor > 0 &&
                          'text-badge-green-foreground',
                      )}
                    >
                      {summary.rewardsMinor > 0 ? '+' : ''}
                      {formatSalary({ amountMinor: summary.rewardsMinor })}
                    </dd>
                    {summary.bonusMinor > 0 && summary.premiumMinor > 0 ? (
                      <dd className="text-caption leading-snug tabular-nums">
                        ბონუსი{' '}
                        {formatSalary({ amountMinor: summary.bonusMinor })}
                        {' · '}
                        პრემია{' '}
                        {formatSalary({ amountMinor: summary.premiumMinor })}
                      </dd>
                    ) : null}
                  </div>

                  <div
                    className={cn(
                      'flex min-w-0 flex-col gap-1.5 rounded-xl border p-3',
                      summary.fineMinor > 0
                        ? 'border-badge-red-foreground/15 bg-badge-red/20'
                        : 'border-border/60 bg-card/40',
                    )}
                  >
                    <dt className="flex items-center gap-1.5 text-xs text-muted-foreground">
                      <IconAlertTriangle
                        className={cn(
                          'size-icon-sm shrink-0',
                          summary.fineMinor > 0 && 'text-badge-red-foreground',
                        )}
                        aria-hidden="true"
                      />
                      <span className="truncate">ჯარიმა</span>
                    </dt>
                    <dd
                      className={cn(
                        'text-base leading-tight font-semibold whitespace-nowrap tabular-nums md:text-lg',
                        summary.fineMinor > 0 && 'text-badge-red-foreground',
                      )}
                    >
                      {summary.fineMinor > 0 ? '-' : ''}
                      {formatSalary({ amountMinor: summary.fineMinor })}
                    </dd>
                  </div>
                </dl>
              </div>
            ) : (
              <p className="rounded-xl border border-dashed border-border/70 bg-muted/20 px-3 py-2.5 text-xs leading-relaxed text-muted-foreground">
                გაცემული უწყისი, ბონუსები და ჯარიმები ჯერ არ დაფიქსირებულა.
              </p>
            )}
          </>
        )}
      </CardContent>
    </Card>
  )
}
