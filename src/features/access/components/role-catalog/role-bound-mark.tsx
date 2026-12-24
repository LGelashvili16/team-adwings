import { IconLock } from '@tabler/icons-react'

export const roleBoundLabel = 'მხოლოდ როლით, ცალკე ვერ დაიშვება'

/** Marks a permission that an individual exception cannot add. */
export function RoleBoundMark() {
  return (
    <span
      title={roleBoundLabel}
      className="inline-flex shrink-0 text-muted-foreground"
    >
      <IconLock className="size-icon-sm" aria-hidden="true" />
      <span className="sr-only">{roleBoundLabel}</span>
    </span>
  )
}
