import { useRef, useState } from 'react'
import { IconClockEdit, IconHistory } from '@tabler/icons-react'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '#/components/ui/sheet'
import { Card, CardContent, CardHeader, CardTitle } from '#/components/ui/card'
import { AttendanceCorrectionForm } from './attendance-correction-form'
import { AttendanceReviewHistory } from './attendance-review-history'
import type { ReviewSession } from '../attendance.types'

export function AttendanceCorrectionSheet({
  session,
  open,
  onClose,
}: {
  session: ReviewSession
  open: boolean
  onClose: () => void
}) {
  const [busy, setBusy] = useState(false)
  const popupRef = useRef<HTMLDivElement>(null)
  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        if (!next && !busy) onClose()
      }}
    >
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
              <IconClockEdit className="size-icon-lg" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <SheetTitle className="text-section-title">
                დროის შესწორება
              </SheetTitle>
              <SheetDescription className="text-caption truncate">
                {session.employeeName}
              </SheetDescription>
            </div>
          </div>
        </SheetHeader>
        <div className="app-scrollbar flex min-h-0 flex-1 flex-col gap-group-gap overflow-y-auto p-4 sm:p-6">
          {open ? (
            <>
              <AttendanceCorrectionForm
                key={`${session.id}:${session.revision}`}
                session={session}
                close={onClose}
                onPending={setBusy}
              />
              <Card className="gap-0 overflow-hidden rounded-2xl py-0 shadow-card">
                <CardHeader className="border-b border-border/60 bg-muted/20 px-4 py-3 md:px-5">
                  <CardTitle className="text-card-title flex items-center gap-2">
                    <IconHistory
                      className="size-icon-md text-muted-foreground"
                      aria-hidden="true"
                    />
                    ცვლილებების ისტორია
                  </CardTitle>
                </CardHeader>
                <CardContent className="p-4 md:p-5">
                  <AttendanceReviewHistory
                    sessionId={session.id}
                    timezone={session.timezone}
                    embedded
                  />
                </CardContent>
              </Card>
            </>
          ) : null}
        </div>
      </SheetContent>
    </Sheet>
  )
}
