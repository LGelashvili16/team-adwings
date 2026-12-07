import { Card, CardContent, CardHeader, CardTitle } from '#/components/ui/card'
import { cn } from '#/lib/utils'
import type { Icon } from '@tabler/icons-react'
import type { ReactNode } from 'react'

/** Card shell shared by the rate groups, matching the payroll settings cards. */
export function RulesCard({
  icon: CardIcon,
  title,
  children,
  contentClassName,
}: {
  icon: Icon
  title: string
  children: ReactNode
  contentClassName?: string
}) {
  return (
    <Card className="@container min-w-0 gap-0 rounded-2xl shadow-card [--card-spacing:--spacing(5)]">
      <CardHeader className="border-b border-border/60">
        <CardTitle className="text-card-title flex items-center gap-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <CardIcon className="size-icon-lg" aria-hidden="true" />
          </span>
          <h2>{title}</h2>
        </CardTitle>
      </CardHeader>
      <CardContent className={cn('px-0', contentClassName)}>
        {children}
      </CardContent>
    </Card>
  )
}
