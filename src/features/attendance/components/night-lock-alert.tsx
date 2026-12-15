import { useRef, useState } from 'react'
import { IconClockPause, IconLockOpen } from '@tabler/icons-react'
import { Alert, AlertDescription, AlertTitle } from '#/components/ui/alert'
import { Button } from '#/components/ui/button'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '#/components/ui/sheet'
import { formatAttendanceTime } from '../attendance.rules'
import type { NightLock } from '../attendance.types'
import { NightLockLiftForm } from './night-lock-lift-form'

/**
 * Notice on the employee attendance page while a night clock-out lock is in force. Company-wide
 * correctors may lift it early; other readers only see until when it lasts.
 */
export function NightLockAlert({
  lock,
  timezone,
  employeeName,
  canLift,
}: {
  lock: NightLock
  timezone: string
  employeeName: string
  canLift: boolean
}) {
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const popupRef = useRef<HTMLDivElement>(null)
  return (
    <Alert variant="warning">
      <IconClockPause aria-hidden="true" />
      <AlertTitle>
        სამუშაოს დაწყება შეზღუდულია{' '}
        {formatAttendanceTime(lock.endsAt, timezone)}-მდე
      </AlertTitle>
      <AlertDescription className="flex flex-col items-start gap-3">
        <p>
          თანამშრომელმა სამუშაო საათების შემდეგ დაწყებული სესია ღამით,{' '}
          {formatAttendanceTime(lock.clockedOutAt, timezone)}-ზე დაასრულა.
          ხელახლა დაწყება 3 საათით შეიზღუდა და თავისით მოიხსნება.
        </p>
        {canLift ? (
          <Sheet
            open={open}
            onOpenChange={(next) => {
              if (!busy) setOpen(next)
            }}
          >
            <SheetTrigger
              render={<Button variant="outline" depth="raised" size="sm" />}
            >
              <IconLockOpen data-icon="inline-start" aria-hidden="true" />
              შეზღუდვის მოხსნა
            </SheetTrigger>
            <SheetContent
              ref={popupRef}
              initialFocus={popupRef}
              side="right"
              showCloseButton={!busy}
              className="gap-0 data-[side=right]:w-full data-[side=right]:sm:max-w-xl motion-reduce:transition-none"
            >
              <SheetHeader className="shrink-0 border-b border-border/60 px-5 py-4 pr-12 md:px-6">
                <div className="flex items-center gap-3">
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary md:size-9">
                    <IconLockOpen className="size-icon-lg" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <SheetTitle className="text-section-title">
                      ღამის შეზღუდვის მოხსნა
                    </SheetTitle>
                    <SheetDescription className="text-caption truncate">
                      {employeeName}
                    </SheetDescription>
                  </div>
                </div>
              </SheetHeader>
              <div className="app-scrollbar min-h-0 flex-1 overflow-y-auto p-4 md:p-6">
                <NightLockLiftForm
                  lock={lock}
                  onPending={setBusy}
                  close={() => setOpen(false)}
                />
              </div>
            </SheetContent>
          </Sheet>
        ) : null}
      </AlertDescription>
    </Alert>
  )
}
