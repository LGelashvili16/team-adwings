import type { ReactNode } from 'react'
import {
  IconCalendarOff,
  IconCalendarPause,
  IconCashOff,
  IconClockShare,
  IconFirstAidKit,
  IconSun,
} from '@tabler/icons-react'
import { cn } from '#/lib/utils'
import { kindAccentClasses, kindLabels } from '../leave.presentation'
import type { LeaveKind } from '../leave.types'

const kindIcons = {
  day_off: IconCalendarPause,
  unpaid_day_off: IconCalendarOff,
  vacation: IconSun,
  sick_leave: IconFirstAidKit,
  unpaid_leave: IconCashOff,
  early_leave: IconClockShare,
} as const satisfies Record<LeaveKind, unknown>

/** Request type with its icon, shared by the request lists and the attendance history. */
export function LeaveKindBadge({
  kind,
  children,
}: {
  kind: LeaveKind
  /** Extra state markers placed inside the badge, such as an unread dot. */
  children?: ReactNode
}) {
  const Icon = kindIcons[kind]
  return (
    <span className="relative inline-flex items-center gap-1.5 rounded-lg border border-border/70 bg-muted/25 py-1 pr-2.5 pl-1.5 text-xs font-medium whitespace-nowrap text-foreground">
      <span
        className={cn(
          'flex size-5 shrink-0 items-center justify-center rounded-md ring-1 ring-inset',
          kindAccentClasses[kind],
        )}
      >
        <Icon className="size-icon-xs" aria-hidden="true" />
      </span>
      {kindLabels[kind]}
      {children}
    </span>
  )
}
