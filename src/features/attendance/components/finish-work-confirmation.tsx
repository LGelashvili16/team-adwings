import { useState } from 'react'
import { IconAlertTriangle, IconClock } from '@tabler/icons-react'
import type { RefObject } from 'react'
import { Badge } from '#/components/ui/badge'
import { Button } from '#/components/ui/button'
import { Spinner } from '#/components/ui/spinner'
import { useModal } from '#/hooks/use-modal'
import { formatGeorgianDate } from '#/lib/date-format'
import {
  NIGHT_CLOCK_OUT_LOCK_HOURS,
  formatAttendanceDuration,
  formatAttendanceTime,
  formatWorkedTime,
} from '../attendance.rules'
import { Alert, AlertDescription } from '#/components/ui/alert'
import { workDurationStatus } from '../attendance.presentation'
import { useElapsedSeconds } from '../hooks/use-elapsed-seconds'

export function FinishWorkConfirmation({
  oldSession,
  needsReview = false,
  workDate,
  workedSeconds,
  clockStartedAt,
  remainingSeconds,
  nightLock = null,
  finish,
  submitting,
}: {
  oldSession: boolean
  needsReview?: boolean
  workDate?: string
  workedSeconds: number
  clockStartedAt: number
  remainingSeconds: number
  /**
   * Own after-hours session that locks clock-in when finished at night: the server time of the
   * overview sample, the seconds from it until the lock window opens (0 inside it) and the
   * session's timezone. The server decides authoritatively at clock-out.
   */
  nightLock?: {
    serverNow: string
    secondsUntilWindow: number
    timezone: string
  } | null
  finish: () => Promise<boolean>
  submitting: RefObject<boolean>
}) {
  const { closeModal } = useModal()
  const [pending, setPending] = useState(false)
  const elapsed = useElapsedSeconds(true, clockStartedAt)
  const totalSeconds = workedSeconds + elapsed
  const remaining = Math.max(0, remainingSeconds - elapsed)
  const durationStatus = workDurationStatus(totalSeconds)
  const early = remaining > 0
  const lockEndsAt =
    nightLock && nightLock.secondsUntilWindow - elapsed <= 0
      ? new Date(
          Date.parse(nightLock.serverNow) +
            (elapsed + NIGHT_CLOCK_OUT_LOCK_HOURS * 3600) * 1000,
        ).toISOString()
      : null

  async function confirm() {
    if (submitting.current) return
    submitting.current = true
    setPending(true)
    try {
      const success = await finish()
      submitting.current = false
      if (success) closeModal()
    } finally {
      submitting.current = false
      setPending(false)
    }
  }

  return (
    <div className="flex flex-col gap-group-gap">
      <div className="flex items-start gap-group-gap rounded-xl border bg-muted/30 p-3.5 sm:p-4">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-muted text-muted-foreground">
          {oldSession ? (
            <IconAlertTriangle className="size-icon-lg" aria-hidden="true" />
          ) : (
            <IconClock className="size-icon-lg" aria-hidden="true" />
          )}
        </span>
        <div className="flex min-w-0 flex-col items-start gap-group-gap">
          <Badge variant={needsReview ? 'red' : early ? 'yellow' : 'secondary'}>
            {oldSession
              ? 'წინა დღეს დაწყებული'
              : early
                ? 'ადრე დასრულება'
                : 'სამუშაოს დასრულება'}
          </Badge>
          <div className="flex flex-col gap-1">
            <span className="text-caption">
              {oldSession
                ? `${workDate ? formatGeorgianDate(workDate) : ''} დღის აღრიცხული დრო`
                : 'დღეს აღრიცხული დრო'}
            </span>
            <span
              role="timer"
              aria-live="off"
              aria-label="დასრულებამდე აღრიცხული დრო"
              className="text-metric"
            >
              {formatWorkedTime(totalSeconds)}
            </span>
            <Badge
              variant={durationStatus.variant}
              className="h-auto min-h-5 max-w-full whitespace-normal"
            >
              {durationStatus.label}
            </Badge>
            <span className="text-caption">
              მიზანი: 8 სთ მუშაობა + 1 სთ შესვენება
            </span>
          </div>
          {oldSession ? (
            <p className="text-body text-muted-foreground">
              ღია ჩანაწერი დასრულდება მიმდინარე დროით. დრო სრულად მიეკუთვნება
              დაწყების სამუშაო დღეს.
            </p>
          ) : early ? (
            <>
              <div className="flex flex-col gap-1">
                <span className="text-metric">
                  {formatAttendanceDuration(remaining)}
                </span>
                <span className="text-caption">
                  დაგეგმილ დასრულებამდე დარჩენილი დრო
                </span>
              </div>
              <p className="text-body text-muted-foreground">
                გასვლა აღირიცხება ადრე დასრულებად.
              </p>
            </>
          ) : (
            <p className="text-body text-muted-foreground">
              დაადასტურეთ სამუშაოს დასრულება. გასვლის დრო დაფიქსირდება
              დადასტურებისას.
            </p>
          )}
        </div>
      </div>
      {lockEndsAt && nightLock ? (
        <Alert variant="warning">
          <AlertDescription>
            თუ ახლა დაასრულებთ, სამუშაოს ხელახლა დაწყებას 3 საათის განმავლობაში
            ვერ შეძლებთ ({formatAttendanceTime(lockEndsAt, nightLock.timezone)}
            -მდე).
          </AlertDescription>
        </Alert>
      ) : null}
      <div className="flex flex-col-reverse gap-control-gap border-t pt-4 sm:flex-row sm:justify-end">
        <Button
          variant="outline"
          depth="raised"
          disabled={pending}
          onClick={closeModal}
        >
          გაუქმება
        </Button>
        <Button
          depth="raised"
          disabled={pending}
          aria-busy={pending}
          onClick={() => void confirm()}
        >
          {pending ? (
            <Spinner data-icon="inline-start" aria-hidden="true" />
          ) : null}
          დასრულება
        </Button>
      </div>
    </div>
  )
}
