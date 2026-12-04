import { IconX } from '@tabler/icons-react'
import { Avatar, AvatarFallback } from '#/components/ui/avatar'
import { Badge } from '#/components/ui/badge'
import { Button } from '#/components/ui/button'
import {
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '#/components/ui/sheet'
import { accountInitials } from '#/features/access/access.presentation'
import { formatGeorgianMonth } from '#/lib/date-format'

/** Review progress for the visible scope; hidden on mobile, where the summary strip repeats it. */
export type ReviewProgress = { needsReviewCount: number; totalItems: number }

export function ReviewSheetHeader({
  employeeName,
  month,
  salaryDescription,
  progress,
  closeDisabled,
  onClose,
}: {
  employeeName: string
  month: string
  /** Null until the employee detail loads. */
  salaryDescription: string | null
  progress: ReviewProgress | null
  closeDisabled: boolean
  onClose: () => void
}) {
  return (
    <SheetHeader className="shrink-0 border-b border-border/60 p-4 pr-14 sm:px-6 sm:py-4 sm:pr-14">
      <div className="flex min-w-0 items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <Avatar
            aria-hidden="true"
            className="size-9 shrink-0 ring-1 ring-border md:size-10"
          >
            <AvatarFallback className="bg-primary/10 font-semibold text-primary">
              {accountInitials(employeeName)}
            </AvatarFallback>
          </Avatar>
          <div className="min-w-0">
            <SheetTitle className="text-section-title wrap-anywhere">
              {employeeName}
            </SheetTitle>
            <SheetDescription className="text-caption flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span>{formatGeorgianMonth(month)}</span>
              {salaryDescription !== null ? (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">{salaryDescription}</span>
                </>
              ) : null}
            </SheetDescription>
          </div>
        </div>
        {progress ? (
          <div className="hidden shrink-0 sm:block">
            <ReviewProgressBadge progress={progress} />
          </div>
        ) : null}
      </div>
      <Button
        variant="ghost"
        size="icon-sm"
        className="absolute top-3.5 right-3.5 md:top-4 md:right-4"
        aria-label="დახურვა"
        disabled={closeDisabled}
        onClick={onClose}
      >
        <IconX aria-hidden="true" />
      </Button>
    </SheetHeader>
  )
}

function ReviewProgressBadge({ progress }: { progress: ReviewProgress }) {
  if (progress.needsReviewCount > 0) {
    return (
      <Badge variant="yellow">
        გადასამოწმებელია ({progress.needsReviewCount})
      </Badge>
    )
  }
  if (progress.totalItems > 0) {
    return <Badge variant="green">მზადაა ({progress.totalItems})</Badge>
  }
  return null
}
