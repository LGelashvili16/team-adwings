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

/**
 * Fixed sheet header: who is being reviewed and their pay term. The month is chosen in the
 * calendar card in the body, next to the days it changes.
 */
export function ReviewSheetHeader({
  employeeName,
  month,
  salaryDescription,
  busy,
  onClose,
}: {
  employeeName: string
  /** Read out with the title, so the dialog names the month it shows. */
  month: string
  /** Null until the employee detail loads. */
  salaryDescription: string | null
  /** A decision is saving: the sheet cannot close. */
  busy: boolean
  onClose: () => void
}) {
  return (
    <SheetHeader className="shrink-0 gap-3 border-b border-border/60 p-4 pr-14 sm:px-6 sm:pr-16">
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
