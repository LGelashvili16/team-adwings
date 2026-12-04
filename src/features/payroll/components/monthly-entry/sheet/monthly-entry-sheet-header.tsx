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

export function MonthlyEntrySheetHeader({
  employeeName,
  month,
  closeDisabled,
  onClose,
}: {
  employeeName: string
  month: string
  closeDisabled: boolean
  onClose: () => void
}) {
  return (
    <SheetHeader className="shrink-0 border-b border-border/60 p-4 pr-14 sm:px-6 sm:py-4 sm:pr-16">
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
          <SheetDescription className="text-caption">
            {formatGeorgianMonth(month)}
          </SheetDescription>
        </div>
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
