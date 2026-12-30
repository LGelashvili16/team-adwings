import { IconArrowLeft } from '@tabler/icons-react'
import { Button } from '#/components/ui/button'
import type { ComponentProps, ReactElement, ReactNode } from 'react'

/**
 * The back link of a detail page, placed alone above the title. For a page opened from a list
 * with filters, use `ListBackLink`, which also restores the list.
 */
export function BackLink({
  render,
  onClick,
  children,
}: {
  render: ReactElement
  onClick?: ComponentProps<typeof Button>['onClick']
  children: ReactNode
}) {
  return (
    <Button
      variant="outline-solid"
      size="md"
      depth="raised"
      className="w-fit rounded-full has-data-[icon=inline-start]:pr-4 has-data-[icon=inline-start]:pl-3"
      nativeButton={false}
      role="link"
      render={render}
      onClick={onClick}
    >
      <IconArrowLeft data-icon="inline-start" aria-hidden="true" />
      {children}
    </Button>
  )
}
