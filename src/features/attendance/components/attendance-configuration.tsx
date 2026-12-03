import { useQuery } from '@tanstack/react-query'
import { IconClockHour4 } from '@tabler/icons-react'
import { readAttendanceSettings } from '../attendance.functions'
import { Card, CardContent, CardHeader, CardTitle } from '#/components/ui/card'
import { Alert, AlertDescription } from '#/components/ui/alert'
import { Skeleton } from '#/components/ui/skeleton'
import { AttendanceLimitForm } from './attendance-limit-form'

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
        <div className="max-w-xl" aria-hidden="true">
          <Skeleton className="h-72 rounded-2xl" />
        </div>
      </div>
    )
  const result = query.data
  if (query.isError || !result?.ok)
    return (
      <Alert variant="destructive">
        <AlertDescription>
          {result && !result.ok
            ? result.message
            : 'დასწრების პარამეტრები ვერ ჩაიტვირთა.'}
        </AlertDescription>
      </Alert>
    )
  const settings = result.value
  return (
    <div className="max-w-xl">
      <Card className="rounded-2xl shadow-card [--card-spacing:--spacing(5)] sm:[--card-spacing:--spacing(6)]">
        <CardHeader className="border-b border-border/60">
          <CardTitle className="flex items-center gap-3 text-card-title">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-xl border border-border/60 bg-muted/70 text-muted-foreground">
              <IconClockHour4 className="size-4" aria-hidden="true" />
            </span>
            ავტომატური სამუშაოს დასრულება
          </CardTitle>
        </CardHeader>
        <CardContent>
          <AttendanceLimitForm
            key={settings.setting.revision}
            setting={settings.setting}
          />
        </CardContent>
      </Card>
    </div>
  )
}
