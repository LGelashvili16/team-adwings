import { useRef, useState } from 'react'
import { IconLock, IconLockOpen } from '@tabler/icons-react'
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
import { formatAttendanceDateTime } from '../attendance.rules'
import type { ClockBlock } from '../attendance.types'
import { ClockUnblockForm } from './clock-unblock-form'

/**
 * Persistent notice on the employee attendance page while clock-in is blocked. Company-wide
 * correctors get the unblock Sheet; other readers only see why the employee is blocked.
 */
export function ClockBlockAlert({
  block,
  employeeName,
  canUnblock,
}: {
  block: ClockBlock
  employeeName: string
  canUnblock: boolean
}) {
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const popupRef = useRef<HTMLDivElement>(null)
  const { session } = block
  return (
    <Alert variant="destructive">
      <IconLock aria-hidden="true" />
      <AlertTitle>სამუშაოს დაწყება დაბლოკილია</AlertTitle>
      <AlertDescription className="flex flex-col items-start gap-3">
        <p>
          სამუშაო საათების შემდეგ{' '}
          {formatAttendanceDateTime(session.startedAt, session.timezone)}-ზე
          დაწყებულ სესიაზე გასვლა არ დაფიქსირდა და სისტემამ ის{' '}
          {formatAttendanceDateTime(session.endedAt, session.timezone)}-ზე
          დაასრულა. განბლოკვამდე ეს სესია 0 საათად ითვლება. გადაამოწმეთ
          ნამუშევარი საათები და განბლოკეთ შესვლა.
        </p>
        {canUnblock ? (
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
              საათების გადამოწმება და განბლოკვა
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
                      შესვლის განბლოკვა
                    </SheetTitle>
                    <SheetDescription className="text-caption truncate">
                      {employeeName}
                    </SheetDescription>
                  </div>
                </div>
              </SheetHeader>
              <div className="app-scrollbar min-h-0 flex-1 overflow-y-auto p-4 md:p-6">
                <ClockUnblockForm
                  block={block}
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
