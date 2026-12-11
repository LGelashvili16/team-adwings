import { Link } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { motion, useReducedMotion } from 'motion/react'
import {
  IconArrowUpRight,
  IconCalendarPause,
  IconRefresh,
  IconSun,
} from '@tabler/icons-react'
import { Alert, AlertDescription } from '#/components/ui/alert'
import { Button } from '#/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '#/components/ui/card'
import { Skeleton } from '#/components/ui/skeleton'
import { Spinner } from '#/components/ui/spinner'
import { ChartStatFlow } from '#/components/charts/chart-stat-flow'
import { ownDayOffBalanceQuery } from '#/features/leave/day-off-allowance.queries'
import { includedDayOffNote } from '#/features/leave/leave.presentation'
import { cn } from '#/lib/utils'
import { buildLeaveMeters } from '../dashboard-widgets.rules'
import type { AllowanceMeter } from '../dashboard-widgets.rules'

const barEase = [0.23, 1, 0.32, 1] as const
const maxSegmentedDays = 8

function AllowanceBarRow({
  label,
  meterLabel,
  unit,
  meter,
  tone,
  delay,
  note,
}: {
  label: string
  meterLabel: string
  unit: string
  meter: AllowanceMeter
  tone: 'emerald' | 'amber'
  delay: number
  note?: { text: string; description: string } | null
}) {
  const reducedMotion = useReducedMotion()
  const emerald = tone === 'emerald'
  const Icon = emerald ? IconCalendarPause : IconSun
  const segmented = meter.capacity > 0 && meter.capacity <= maxSegmentedDays
  const statusText =
    meter.remaining === 0
      ? 'ამოწურულია'
      : meter.extra > 0
        ? `დაგროვილია +${meter.extra} დღე`
        : meter.used > 0
          ? `გამოყენებულია ${meter.used} დღე`
          : 'ხელმისაწვდომია'
  const fillClass = emerald
    ? 'bg-gradient-to-r from-badge-green-foreground/75 to-badge-green-foreground'
    : 'bg-gradient-to-r from-badge-orange-foreground/75 to-badge-orange-foreground'

  return (
    <div className="flex flex-col gap-2 rounded-xl border border-border/60 bg-muted/25 px-3 py-2.5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
        <span className="flex items-center gap-1.5 text-xs font-medium whitespace-nowrap text-foreground/90">
          <Icon
            className={cn(
              'size-icon-sm shrink-0',
              emerald
                ? 'text-badge-green-foreground'
                : 'text-badge-orange-foreground',
            )}
            aria-hidden="true"
          />
          {label}
        </span>
        <div className="flex shrink-0 items-baseline gap-1 whitespace-nowrap tabular-nums">
          {note ? (
            <span className="text-caption mr-1 whitespace-nowrap">
              <span aria-hidden="true">{note.text}</span>
              <span className="sr-only">{note.description}</span>
            </span>
          ) : null}
          <ChartStatFlow
            value={meter.remaining}
            label={`${label} დარჩენილი`}
            labelClassName="sr-only"
            valueClassName="text-lg leading-none font-semibold tracking-tight text-foreground @min-[16rem]/leave:text-2xl"
          />
          <span className="text-caption whitespace-nowrap">
            / {meter.annual} {unit}
          </span>
        </div>
      </div>

      {segmented ? (
        <div
          role="meter"
          aria-label={meterLabel}
          aria-valuemin={0}
          aria-valuemax={meter.capacity}
          aria-valuenow={meter.remaining}
          aria-valuetext={`${meter.remaining} ${unit} დარჩენილია ${meter.annual}-დან`}
          className="grid gap-1.5"
          style={{
            gridTemplateColumns: `repeat(${meter.capacity}, minmax(0, 1fr))`,
          }}
        >
          {Array.from({ length: meter.capacity }, (_, index) => {
            const active = index < meter.remaining
            return (
              <div
                key={index}
                aria-hidden="true"
                className="h-2.5 overflow-hidden rounded-full bg-background/80 p-[1.5px] ring-1 ring-inset ring-border/60"
              >
                {active ? (
                  <motion.div
                    initial={{ scaleX: reducedMotion ? 1 : 0 }}
                    animate={{ scaleX: 1 }}
                    transition={{
                      duration: reducedMotion ? 0 : 0.24,
                      delay: reducedMotion ? 0 : delay + index * 0.035,
                      ease: barEase,
                    }}
                    style={{ transformOrigin: 'left center' }}
                    className={cn('h-full w-full rounded-full', fillClass)}
                  />
                ) : null}
              </div>
            )
          })}
        </div>
      ) : (
        <div
          role="meter"
          aria-label={meterLabel}
          aria-valuemin={0}
          aria-valuemax={meter.capacity}
          aria-valuenow={meter.remaining}
          aria-valuetext={`${meter.remaining} ${unit} დარჩენილია ${meter.annual}-დან`}
          className="relative h-2.5 w-full overflow-hidden rounded-full bg-background/80 p-[1.5px] ring-1 ring-inset ring-border/60"
        >
          <motion.div
            initial={{ scaleX: reducedMotion ? meter.fillRatio : 0 }}
            animate={{ scaleX: meter.fillRatio }}
            transition={{
              duration: reducedMotion ? 0 : 0.28,
              delay: reducedMotion ? 0 : delay,
              ease: barEase,
            }}
            style={{ transformOrigin: 'left center' }}
            className={cn('h-full w-full rounded-full', fillClass)}
          />
        </div>
      )}

      <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground tabular-nums">
        <span>{statusText}</span>
        <span>{meter.percent}%</span>
      </div>
    </div>
  )
}

export function DashboardLeaveWidget({ actorId }: { actorId: string }) {
  const query = useQuery(ownDayOffBalanceQuery(actorId))

  return (
    <Card
      size="sm"
      className="@container/leave h-full rounded-2xl bg-gradient-to-br from-primary/5 via-card to-card"
    >
      <CardHeader>
        <div className="flex items-center justify-between gap-control-gap">
          <CardTitle className="text-card-title flex items-center gap-control-gap">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted/80 text-foreground ring-1 ring-inset ring-border/70 md:size-9 md:rounded-xl">
              <IconCalendarPause
                className="size-icon-md md:size-icon-lg"
                aria-hidden="true"
              />
            </span>
            Day off და შვებულება
          </CardTitle>
          <Link
            to="/leave"
            aria-label="Day off და შვებულების გვერდზე გადასვლა"
            className="inline-flex size-control-sm shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted/70 hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
          >
            <IconArrowUpRight className="size-icon-md" aria-hidden="true" />
          </Link>
        </div>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col justify-center gap-2.5">
        {query.isPending ? (
          <div
            role="status"
            aria-busy="true"
            aria-label="Day off და შვებულება იტვირთება"
            className="flex flex-col gap-2.5"
          >
            <Skeleton
              className="h-[5.25rem] w-full rounded-xl"
              aria-hidden="true"
            />
            <Skeleton
              className="h-[5.25rem] w-full rounded-xl"
              aria-hidden="true"
            />
          </div>
        ) : !query.data ? (
          <div className="flex flex-col items-start gap-3">
            <Alert variant="destructive">
              <AlertDescription>
                Day off და შვებულების მონაცემები ვერ ჩაიტვირთა.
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
          (() => {
            const meters = buildLeaveMeters(query.data)
            return (
              <>
                <AllowanceBarRow
                  label="Day off"
                  meterLabel="Day off დღეები"
                  unit="დღე"
                  meter={meters.dayOff}
                  tone="emerald"
                  delay={0}
                />
                <AllowanceBarRow
                  label="შვებულება"
                  meterLabel="შვებულების დღეები"
                  unit="დღე"
                  meter={meters.vacation}
                  tone="amber"
                  delay={0.06}
                  note={includedDayOffNote(query.data)}
                />
              </>
            )
          })()
        )}
      </CardContent>
    </Card>
  )
}
