import { IconX } from '@tabler/icons-react'
import { cn } from 'cn'
import { Button } from '#/components/ui/button'

export const PILL_FILTER_SELECT_CLASS =
  'w-full rounded-full px-3 text-xs md:w-auto md:text-sm dark:shadow-control-raised dark:active:shadow-control-pressed data-[size=default]:h-control-md'

export function FilterResetButton({
  onClick,
  className,
  label = 'ფილტრების გასუფთავება',
}: {
  onClick: () => void
  className?: string
  label?: string
}) {
  return (
    <Button
      type="button"
      variant="destructive"
      depth="raised"
      aria-label={label}
      title={label}
      className={cn(
        'h-control-md w-full rounded-full px-3 text-xs md:size-control-md md:w-9 md:p-0 md:text-sm',
        className,
      )}
      onClick={onClick}
    >
      <IconX className="size-icon-sm md:size-icon-md" aria-hidden="true" />
      <span className="md:sr-only">გასუფთავება</span>
    </Button>
  )
}
