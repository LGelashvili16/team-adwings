import { format, parseISO } from 'date-fns'
import { ka } from 'date-fns/locale'
import { IconDots, IconEdit } from '@tabler/icons-react'
import { Button } from '#/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '#/components/ui/dropdown-menu'
import { formatAttendanceTime } from '../attendance.rules'
import type { ReviewSession } from '../attendance.types'

/**
 * Actions menu of one calendar day card. A day can hold several sessions, so each editable session
 * gets its own item named by its times; a single session keeps the plain label.
 */
export function AttendanceDayActions({
  date,
  sessions,
  onEdit,
  label = 'რედაქტირება',
}: {
  date: string
  /** Item text; payroll names the action დროის შესწორება. */
  label?: string
  sessions: readonly ReviewSession[]
  onEdit: (sessionId: string) => void
}) {
  const editable = sessions
    .filter((session) => session.canReview || session.canCorrect)
    .sort((a, b) => a.startedAt.localeCompare(b.startedAt))
  if (!editable.length) return null
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="ghost"
            size="icon-xs"
            className="-my-1 -mr-1"
            aria-label={`${format(parseISO(date), 'd MMMM', { locale: ka })}: მოქმედებები`}
          />
        }
      >
        <IconDots aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-max min-w-40">
        {editable.map((session) => (
          <DropdownMenuItem key={session.id} onClick={() => onEdit(session.id)}>
            <IconEdit aria-hidden="true" />
            {editable.length === 1 ? (
              label
            ) : (
              <span className="tabular-nums">
                {label} ·{' '}
                {formatAttendanceTime(session.startedAt, session.timezone)}
                {' - '}
                {session.endedAt
                  ? formatAttendanceTime(session.endedAt, session.timezone)
                  : 'მიმდინარე'}
              </span>
            )}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
