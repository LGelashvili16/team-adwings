import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '#/components/ui/card'
import { cn } from '#/lib/utils'
import type { Icon } from '@tabler/icons-react'
import type { ReactNode } from 'react'

/**
 * Card shell shared by the rate groups. The optional description names who the group affects,
 * and the action slot holds a status such as the unsaved-change badge.
 */
export function RulesCard({
  icon: CardIcon,
  title,
  description,
  action,
  children,
  className,
  contentClassName,
}: {
  icon: Icon
  title: string
  description?: ReactNode
  action?: ReactNode
  /** Omit for a header-only status card. */
  children?: ReactNode
  className?: string
  contentClassName?: string
}) {
  return (
    <Card
      className={cn(
        '@container min-w-0 gap-0 rounded-2xl shadow-card [--card-spacing:--spacing(5)]',
        className,
      )}
    >
      <CardHeader
        className={cn(
          // Narrow cards put the action under the title so the title never squeezes into two lines.
          'grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 has-data-[slot=card-action]:grid-cols-[auto_minmax(0,1fr)] @md:has-data-[slot=card-action]:grid-cols-[auto_minmax(0,1fr)_auto]',
          children ? 'border-b border-border/60' : undefined,
        )}
      >
        <span
          className={cn(
            'flex size-9 shrink-0 items-center justify-center self-center rounded-xl bg-primary/10 text-primary',
            description && 'row-span-2',
          )}
        >
          <CardIcon className="size-icon-lg" aria-hidden="true" />
        </span>
        <CardTitle className="text-card-title col-start-2">
          <h2>{title}</h2>
        </CardTitle>
        {description ? (
          <CardDescription className="text-caption col-start-2">
            {description}
          </CardDescription>
        ) : null}
        {action ? (
          <CardAction
            className={cn(
              'col-start-2 row-span-1 row-start-auto mt-1 justify-self-start @md:col-start-3 @md:row-start-1 @md:mt-0 @md:self-center @md:justify-self-end',
              description && '@md:row-span-2',
            )}
          >
            {action}
          </CardAction>
        ) : null}
      </CardHeader>
      {children ? (
        <CardContent className={cn('px-0', contentClassName)}>
          {children}
        </CardContent>
      ) : null}
    </Card>
  )
}
