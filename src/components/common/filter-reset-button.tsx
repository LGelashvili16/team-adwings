import { IconX } from '@tabler/icons-react'
import { cn } from 'cn'
import { Button } from '#/components/ui/button'

export const PILL_FILTER_SELECT_CLASS =
  'w-full rounded-full px-3 dark:shadow-control-raised dark:active:shadow-control-pressed data-[size=default]:h-11 md:w-auto md:data-[size=default]:h-9'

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
        'h-11 w-full rounded-full px-3 md:size-9 md:w-9 md:p-0',
        className,
      )}
      onClick={onClick}
    >
      <IconX aria-hidden="true" />
      <span className="md:sr-only">გასუფთავება</span>
    </Button>
  )
}
