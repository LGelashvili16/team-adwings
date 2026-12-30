import type { ReactNode } from 'react'
import { IconInfoCircle } from '@tabler/icons-react'
import { Button } from '#/components/ui/button'
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from '#/components/ui/popover'
import { cn } from '#/lib/utils'

/**
 * Icon-only button beside a page title that opens a short explanation of a page-wide rule,
 * such as how long data is kept. Children are the explanation paragraphs. Use `plain` beside a
 * field label, where only the icon shows, without a button frame.
 */
export function InfoPopover({
  label,
  title,
  plain = false,
  children,
}: {
  /** Georgian accessible name and tooltip of the icon button. */
  label: string
  title: string
  /** Shows only the icon, without the raised round button. */
  plain?: boolean
  children: ReactNode
}) {
  return (
    <Popover>
      <PopoverTrigger
        render={
          <Button
            type="button"
            variant={plain ? 'ghost' : 'outline'}
            depth={plain ? undefined : 'raised'}
            size={plain ? 'icon-xs' : 'icon-sm'}
            className={cn(
              'rounded-full text-muted-foreground',
              plain &&
                'hover:bg-transparent aria-expanded:bg-transparent dark:hover:bg-transparent [&_svg]:size-4!',
            )}
            aria-label={label}
            title={label}
          />
        }
      >
        <IconInfoCircle aria-hidden="true" />
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="w-80 max-w-[calc(100vw-2rem)] gap-3 rounded-xl p-4 shadow-popover md:w-auto"
      >
        <PopoverHeader className="gap-2">
          {/* On desktop the single-line title sets the popover width; the text below wraps to it. */}
          <PopoverTitle className="flex items-center gap-2 text-card-title md:whitespace-nowrap">
            <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <IconInfoCircle className="size-4" aria-hidden="true" />
            </span>
            {title}
          </PopoverTitle>
          <PopoverDescription
            render={<div />}
            className="flex flex-col gap-2 leading-relaxed md:w-0 md:min-w-full"
          >
            {children}
          </PopoverDescription>
        </PopoverHeader>
      </PopoverContent>
    </Popover>
  )
}
