import { IconMoonStars } from '@tabler/icons-react'
import { Alert, AlertDescription, AlertTitle } from '#/components/ui/alert'
import { formatAttendanceTime } from '../attendance.rules'
import type { RestPeriod } from '../attendance.types'

/**
 * Shown on the clock card in place of the start button during the evening rest period. The
 * attendance query refetches when it ends, so the button returns without a page refresh.
 */
export function RestPeriodNotice({
  restPeriod,
  timezone,
  className,
}: {
  restPeriod: RestPeriod
  timezone: string
  className?: string
}) {
  const until = formatAttendanceTime(restPeriod.endsAt, timezone)
  return (
    <Alert variant="info" role="status" className={className}>
      <IconMoonStars aria-hidden="true" />
      <AlertTitle>
        სამუშაოს დაწყება შესაძლებელი იქნება{' '}
        {/* Keeps the time and its suffix on one line so "-დან" never wraps alone. */}
        <span className="whitespace-nowrap">
          <time dateTime={restPeriod.endsAt} className="tabular-nums">
            {until}
          </time>
          -დან
        </span>
      </AlertTitle>
      <AlertDescription>
        ახლა დასვენების პერიოდია. ღილაკი {until}-ზე ავტომატურად გამოჩნდება.
      </AlertDescription>
    </Alert>
  )
}

/**
 * HR's employee attendance page during the employee's evening rest period. HR is only informed:
 * manual entries stay allowed, because the employee may really have worked then.
 */
export function RestPeriodHrAlert({
  restPeriod,
  timezone,
}: {
  restPeriod: RestPeriod
  timezone: string
}) {
  const from = formatAttendanceTime(restPeriod.startsAt, timezone)
  const until = formatAttendanceTime(restPeriod.endsAt, timezone)
  return (
    <Alert variant="info" role="status">
      <IconMoonStars aria-hidden="true" />
      <AlertTitle>
        დასვენების პერიოდი{' '}
        <time dateTime={restPeriod.endsAt} className="tabular-nums">
          {until}
        </time>
        -მდე
      </AlertTitle>
      <AlertDescription>
        {from}-დან {until}-მდე თანამშრომელი სამუშაოს თავად ვერ დაიწყებს. თუ ამ
        დროს მაინც მუშაობს, დასწრება შეგიძლიათ „დასწრების აღრიცხვით“ დაამატოთ.
      </AlertDescription>
    </Alert>
  )
}
