import { IconX } from '@tabler/icons-react'
import { Avatar, AvatarFallback } from '#/components/ui/avatar'
import { Button } from '#/components/ui/button'
import {
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '#/components/ui/sheet'
import { accountInitials } from '#/features/access/access.presentation'
import { formatGeorgianMonth } from '#/lib/date-format'
import { ReviewMonthStepper } from './review-month-stepper'

/**
 * Fixed sheet header: who is being reviewed, their pay term, and the month. The month stays
 * here rather than in the scrolling body so it remains reachable while a month loads or fails.
 */
export function ReviewSheetHeader({
  employeeName,
  month,
  salaryDescription,
  busy,
  onMonthChange,
  onClose,
}: {
  employeeName: string
  month: string
  /** Null until the employee detail loads. */
  salaryDescription: string | null
  /** A decision is saving: the sheet can neither close nor change month. */
  busy: boolean
  onMonthChange: (month: string) => void
  onClose: () => void
}) {
  return (
    <SheetHeader className="shrink-0 gap-3 border-b border-border/60 p-4 pr-14 sm:flex-row sm:items-center sm:justify-between sm:px-6 sm:pr-16">
      <div className="flex min-w-0 items-center gap-3">
        <Avatar
          aria-hidden="true"
          className="size-10 shrink-0 ring-1 ring-border"
        >
          <AvatarFallback className="bg-primary/10 font-semibold text-primary">
            {accountInitials(employeeName)}
          </AvatarFallback>
        </Avatar>
        <div className="flex min-w-0 flex-col gap-0.5">
          <SheetTitle>
            {/* The token sits on a span: the primitive's own text size would otherwise win. */}
            <span className="text-card-title font-semibold wrap-anywhere">
              {employeeName}
            </span>
          </SheetTitle>
          <SheetDescription className="text-caption tabular-nums">
            <span className="sr-only">{formatGeorgianMonth(month)} · </span>
            {salaryDescription ?? 'ტარიფი იტვირთება'}
          </SheetDescription>
        </div>
      </div>
      <ReviewMonthStepper
        month={month}
        onChange={onMonthChange}
        disabled={busy}
      />
      <Button
        variant="ghost"
        size="icon-sm"
        className="absolute top-4 right-3.5 sm:right-4"
        aria-label="დახურვა"
        disabled={busy}
        onClick={onClose}
      >
        <IconX aria-hidden="true" />
      </Button>
    </SheetHeader>
  )
}
