import type { ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { IconClockHour4, IconHourglass } from '@tabler/icons-react'
import { readAttendanceSettings } from '../attendance.functions'
import { Card, CardContent, CardHeader, CardTitle } from '#/components/ui/card'
import { Skeleton } from '#/components/ui/skeleton'
import { AttendanceAutoCheckoutForm } from './attendance-auto-checkout-form'
import { AttendanceStartGraceForm } from './attendance-start-grace-form'
import { LoadErrorAlert } from '#/components/common/load-error-alert'

export function AttendanceConfiguration({ actorId }: { actorId: string }) {
  const query = useQuery({
    queryKey: ['attendance-configuration', actorId],
    queryFn: () => readAttendanceSettings(),
    retry: false,
  })
  if (query.isPending)
    return (
      <div
        role="status"
        aria-busy="true"
        aria-label="დასწრების პარამეტრები იტვირთება"
      >
        <div
          className="grid max-w-6xl items-start gap-4 lg:grid-cols-2"
          aria-hidden="true"
        >
          <Skeleton className="h-72 rounded-2xl" />
          <Skeleton className="h-96 rounded-2xl" />
        </div>
      </div>
    )
  const result = query.data
  // A failed background refetch keeps the last good result; keep showing it.
  if (!result?.ok)
    return (
      <LoadErrorAlert
        onRetry={() => query.refetch()}
        retrying={query.isFetching}
      >
        {result ? result.message : 'დასწრების პარამეტრები ვერ ჩაიტვირთა.'}
      </LoadErrorAlert>
    )
  const settings = result.value
  // Both forms share one revisioned row: remounting on a new revision keeps each form's version current.
  return (
    <div className="grid max-w-6xl items-start gap-4 lg:grid-cols-2">
      <SettingCard
        icon={<IconClockHour4 className="size-4" aria-hidden="true" />}
        title="ავტომატური სამუშაოს დასრულება"
      >
        <AttendanceAutoCheckoutForm
          key={settings.setting.revision}
          setting={settings.setting}
        />
      </SettingCard>
      <SettingCard
        icon={<IconHourglass className="size-4" aria-hidden="true" />}
        title="დაგვიანება და ადრე მოსვლა"
      >
        <AttendanceStartGraceForm
          key={settings.setting.revision}
          setting={settings.setting}
        />
      </SettingCard>
    </div>
  )
}

function SettingCard({
  icon,
  title,
  children,
}: {
  icon: ReactNode
  title: string
  children: ReactNode
}) {
  return (
    <Card className="rounded-2xl shadow-card [--card-spacing:--spacing(5)] sm:[--card-spacing:--spacing(6)]">
      <CardHeader className="border-b border-border/60">
        <CardTitle className="flex items-center gap-3 text-card-title">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-xl border border-border/60 bg-muted/70 text-muted-foreground">
            {icon}
          </span>
          {title}
        </CardTitle>
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  )
}
