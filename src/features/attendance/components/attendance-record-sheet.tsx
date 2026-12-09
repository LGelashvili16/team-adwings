import { useRef, useState } from 'react'
import { IconClockEdit, IconHistory } from '@tabler/icons-react'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '#/components/ui/sheet'
import { Button } from '#/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '#/components/ui/card'
import { formatGeorgianDate } from '#/lib/date-format'
import { AttendanceCorrectionForm } from './attendance-correction-form'
import { AttendanceReviewForm } from './attendance-review-form'
import { AttendanceReviewHistory } from './attendance-review-history'
import type { ReviewSession } from '../attendance.types'

/**
 * One place to handle a recorded session: correct its times, approve or reject it, and read its
 * history. Each part appears only when the server granted the matching permission. A correction
 * sends the session back to review, so the two actions save separately.
 */
export function AttendanceRecordSheet({
  session,
  open,
  onClose,
  onSaved,
}: {
  session: ReviewSession
  open: boolean
  onClose: () => void
  /** Runs after a correction or decision saves, so other features can refresh what depends on it. */
  onSaved?: () => void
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
                დასწრების ჩანაწერი
              </SheetTitle>
              <SheetDescription className="text-caption truncate">
                {session.employeeName} · {formatGeorgianDate(session.workDate)}
              </SheetDescription>
            </div>
          </div>
        </SheetHeader>
        <div className="app-scrollbar flex min-h-0 flex-1 flex-col gap-group-gap overflow-y-auto p-4 sm:p-6">
          {open ? (
            <>
              {session.canCorrect ? (
                <AttendanceCorrectionForm
                  key={`correct:${session.id}:${session.revision}`}
                  session={session}
                  close={onClose}
                  onPending={setBusy}
                  onSaved={onSaved}
                />
              ) : null}
              {session.canReview ? (
                <AttendanceReviewForm
                  key={`review:${session.id}:${session.revision}`}
                  session={session}
                  close={onClose}
                  onPending={setBusy}
                  onSaved={onSaved}
                />
              ) : null}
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

/** Table action that opens the record sheet for one session. */
export function AttendanceRecordButton({
  session,
}: {
  session: ReviewSession
}) {
  const [open, setOpen] = useState(false)
  if (!session.canReview && !session.canCorrect) return null
  return (
    <>
      <Button
        variant="outline"
        depth="raised"
        size="sm"
        onClick={() => setOpen(true)}
      >
        რედაქტირება
      </Button>
      <AttendanceRecordSheet
        session={session}
        open={open}
        onClose={() => setOpen(false)}
      />
    </>
  )
}
