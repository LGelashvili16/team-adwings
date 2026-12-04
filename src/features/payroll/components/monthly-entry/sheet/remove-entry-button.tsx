import { IconTrash } from '@tabler/icons-react'
import { Button } from '#/components/ui/button'

export function RemoveEntryButton({
  disabled,
  onClick,
}: {
  disabled: boolean
  onClick: () => void
}) {
  return (
    <Button
      type="button"
      variant="destructive"
      depth="raised"
      disabled={disabled}
      className="self-start"
      onClick={onClick}
    >
      <IconTrash data-icon="inline-start" aria-hidden="true" />
      ჩანაწერის ამოღება
    </Button>
  )
}
