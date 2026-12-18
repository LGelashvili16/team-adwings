import type { ReactNode } from 'react'
import { IconAlertCircle } from '@tabler/icons-react'
import { Alert, AlertDescription } from '#/components/ui/alert'
import { Skeleton } from '#/components/ui/skeleton'

/** Mirrors the loaded layout: the filter toolbar, the summary with bands and calendar, then days. */
export function ReviewSheetLoading() {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="დასწრებით გამოთვლები იტვირთება"
      className="flex flex-col"
    >
      <div
        className="flex flex-col gap-2 border-b px-4 py-3 sm:px-6"
        aria-hidden="true"
      >
        <Skeleton className="h-20 rounded-2xl sm:h-8 sm:rounded-full" />
        <Skeleton className="h-9 rounded-full sm:h-8 sm:w-72" />
      </div>
      <div
        className="flex flex-col gap-3 border-b p-4 sm:px-6"
        aria-hidden="true"
      >
        <Skeleton className="h-3 w-28" />
        <Skeleton className="h-9 w-44" />
        <Skeleton className="h-3 w-36" />
        <Skeleton className="h-36 rounded-xl sm:h-18" />
        <Skeleton className="h-72 rounded-xl" />
      </div>
      <div className="flex flex-col gap-3 p-4 sm:p-6" aria-hidden="true">
        <Skeleton className="h-10 w-48" />
        <Skeleton className="h-52 rounded-2xl" />
        <Skeleton className="h-52 rounded-2xl" />
      </div>
    </div>
  )
}

/**
 * Shows the server's safe Georgian message when available, otherwise a generic retry hint. The
 * month control stays above it, so a month that failed to load can be left for another.
 */
export function ReviewSheetError({
  message,
  monthControl,
}: {
  message: string | null
  monthControl: ReactNode
}) {
  return (
    <div className="flex flex-col gap-3 p-4 sm:p-6">
      {monthControl}
      <Alert variant="destructive">
        <IconAlertCircle aria-hidden="true" />
        <AlertDescription>
          {message ?? 'გამოთვლები ვერ ჩაიტვირთა. სცადეთ ხელახლა.'}
        </AlertDescription>
      </Alert>
    </div>
  )
}
