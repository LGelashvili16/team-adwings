import { useRef, useState } from 'react'
import {
  IconClipboardCheck,
  IconClock,
  IconLogin2,
  IconLogout2,
} from '@tabler/icons-react'
import { Button } from '#/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '#/components/ui/dialog'
import { AttendanceReviewForm } from './attendance-review-form'
import { AttendanceCorrectionSheet } from './attendance-correction-sheet'
import { AttendanceReviewHistory } from './attendance-review-history'
import {
  elapsedSeconds,
  formatAttendanceDateTime,
  formatWorkedTime,
} from '../attendance.rules'
import { formatGeorgianDate } from '#/lib/date-format'
import type { ReviewSession } from '../attendance.types'

export function AttendanceReviewDialog({
  session,
}: {
  session: ReviewSession
}) {
  const [mode, setMode] = useState<'review' | 'correct' | null>(null)
  const [busy, setBusy] = useState(false)
  const popupRef = useRef<HTMLDivElement>(null)
  const canCorrect = session.canCorrect
  if (!session.canReview && !canCorrect) return null
  return (
    <>
      <div className="flex flex-nowrap items-center gap-1.5">
        {session.canReview ? (
          <Button
            variant="outline"
            depth="raised"
            size="sm"
            onClick={() => setMode('review')}
            disabled={!session.endedAt || session.reviewState !== 'pending'}
          >
            განხილვა
          </Button>
        ) : null}
        {canCorrect ? (
          <Button
            variant="outline"
            depth="raised"
            size="sm"
            onClick={() => setMode('correct')}
          >
            შესწორება
          </Button>
        ) : null}
      </div>
      <AttendanceCorrectionSheet
        session={session}
        open={mode === 'correct'}
        onClose={() => setMode(null)}
      />
      <Dialog
        open={mode === 'review'}
        onOpenChange={(open) => {
          if (!open && !busy) setMode(null)
        }}
      >
        <DialogContent
          ref={popupRef}
          initialFocus={popupRef}
          showCloseButton={!busy}
          className="flex max-h-[90svh] flex-col gap-0 overflow-hidden rounded-2xl p-0 shadow-popover sm:max-w-xl"
        >
          <DialogHeader className="shrink-0 border-b border-border/60 px-5 py-4 pr-12 text-left md:px-6">
            <div className="flex items-center gap-3">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <IconClipboardCheck className="size-icon-lg" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <DialogTitle className="text-section-title">
                  დასწრების განხილვა
                </DialogTitle>
                <DialogDescription className="text-caption tabular-nums">
                  {session.employeeName} · {formatGeorgianDate(session.workDate)}
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>
          <div className="app-scrollbar flex min-h-0 flex-1 flex-col gap-group-gap overflow-y-auto p-5 md:p-6">
            <div className="shrink-0 overflow-hidden rounded-2xl border bg-muted/20">
              <dl className="grid gap-3 p-3.5 sm:grid-cols-3">
                <div className="flex flex-col gap-1">
                  <dt className="text-caption flex items-center gap-1.5">
                    <IconLogin2
                      className="size-icon-xs text-emerald-600 dark:text-emerald-400"
                      aria-hidden="true"
                    />
                    მიმდინარე შესვლა
                  </dt>
                  <dd className="text-xs font-medium tabular-nums md:text-sm">
                    {formatAttendanceDateTime(
                      session.startedAt,
                      session.timezone,
                    )}
                  </dd>
                </div>
                <div className="flex flex-col gap-1">
                  <dt className="text-caption flex items-center gap-1.5">
                    <IconLogout2
                      className="size-icon-xs text-amber-600 dark:text-amber-400"
                      aria-hidden="true"
                    />
                    მიმდინარე გასვლა
                  </dt>
                  <dd className="text-xs font-medium tabular-nums md:text-sm">
                    {session.endedAt
                      ? formatAttendanceDateTime(
                          session.endedAt,
                          session.timezone,
                        )
                      : 'მიმდინარე'}
                  </dd>
                </div>
                {session.endedAt ? (
                  <div className="flex flex-col gap-1">
                    <dt className="text-caption flex items-center gap-1.5">
                      <IconClock
                        className="size-icon-xs text-muted-foreground"
                        aria-hidden="true"
                      />
                      აღრიცხული დრო
                    </dt>
                    <dd className="text-xs font-semibold tabular-nums md:text-sm">
                      {formatWorkedTime(
                        elapsedSeconds(session.startedAt, session.endedAt),
                      )}
                    </dd>
                  </div>
                ) : null}
              </dl>
              <p className="text-caption border-t border-border/60 bg-muted/20 px-3.5 py-2.5 tabular-nums">
                თავდაპირველი შესვლა:{' '}
                {session.originalStartedAt
                  ? formatAttendanceDateTime(
                      session.originalStartedAt,
                      session.timezone,
                    )
                  : 'არ არის აღრიცხული'}
                . თავდაპირველი გასვლა:{' '}
                {session.originalEndedAt
                  ? formatAttendanceDateTime(
                      session.originalEndedAt,
                      session.timezone,
                    )
                  : 'არ არის აღრიცხული'}
                .
              </p>
            </div>
            {mode === 'review' ? (
              <AttendanceReviewForm
                key={`${session.id}:${session.revision}`}
                session={session}
                close={() => setMode(null)}
                onPending={setBusy}
              />
            ) : null}
            {mode === 'review' ? (
              <AttendanceReviewHistory
                sessionId={session.id}
                timezone={session.timezone}
              />
            ) : null}
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}
