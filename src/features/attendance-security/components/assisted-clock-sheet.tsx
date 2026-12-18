import { useRef, useState } from 'react'
import { IconClockPlus } from '@tabler/icons-react'
import { Button } from '#/components/ui/button'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '#/components/ui/sheet'
import { ManualAttendanceForm } from '#/features/attendance/components/manual-attendance-form'
import type { RestPeriod } from '#/features/attendance/attendance.types'

export function AssistedClockSheet({
  userId,
  employeeName,
  timezone,
  serverNow,
  restPeriod,
  canApprove,
}: {
  userId: string
  employeeName: string
  timezone: string
  serverNow: string
  /** The employee's rest period window today, so the form explains it before saving. */
  restPeriod: RestPeriod | null
  /** The actor may approve the record on save; the server checks it again. */
  canApprove: boolean
}) {
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const popupRef = useRef<HTMLDivElement>(null)
  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        if (!busy) setOpen(next)
      }}
    >
      <SheetTrigger
        render={
          <Button
            variant="outline"
            depth="raised"
            className="w-full sm:w-auto"
          />
        }
      >
        <IconClockPlus data-icon="inline-start" aria-hidden="true" />
        დასწრების აღრიცხვა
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
              <IconClockPlus className="size-icon-lg" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <SheetTitle className="text-section-title">
                დასწრების აღრიცხვა
              </SheetTitle>
              <SheetDescription className="text-caption truncate">
                {employeeName}
              </SheetDescription>
            </div>
          </div>
        </SheetHeader>
        <div className="app-scrollbar min-h-0 flex-1 overflow-y-auto p-4 md:p-6">
          {open ? (
            <ManualAttendanceForm
              userId={userId}
              employeeName={employeeName}
              timezone={timezone}
              serverNow={serverNow}
              restPeriod={restPeriod}
              canApprove={canApprove}
              onPending={setBusy}
              close={() => setOpen(false)}
            />
          ) : null}
        </div>
      </SheetContent>
    </Sheet>
  )
}
