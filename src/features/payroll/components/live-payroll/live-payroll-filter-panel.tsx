import type { ReactNode } from 'react'
import { IconAdjustmentsHorizontal } from '@tabler/icons-react'
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '#/components/ui/accordion'
import { Badge } from '#/components/ui/badge'
import { FieldGroup } from '#/components/ui/field'
import { useIsMobile } from '#/hooks/use-mobile'
import { formatGeorgianMonth } from '#/lib/date-format'

/**
 * Lays filters out inline on desktop and collapses them into an accordion on
 * mobile, with the active filter count and month visible while collapsed.
 */
export function LivePayrollFilterPanel({
  activeFilterCount,
  month,
  children,
}: {
  activeFilterCount: number
  month: string | undefined
  children: ReactNode
}) {
  const isMobile = useIsMobile()
  if (!isMobile) return children

  return (
    <div className="w-full rounded-xl border bg-card px-3 shadow-card">
      <Accordion>
        <AccordionItem value="filters">
          <AccordionTrigger className="items-center gap-3 py-2.5 text-sm hover:no-underline">
            <span className="flex shrink-0 items-center gap-control-gap font-medium">
              <IconAdjustmentsHorizontal
                className="size-icon-md text-muted-foreground"
                aria-hidden="true"
              />
              ფილტრები
              {activeFilterCount > 0 ? (
                <Badge variant="secondary" className="tabular-nums">
                  {activeFilterCount}
                </Badge>
              ) : null}
            </span>
            {month ? (
              <span className="ml-auto text-right text-xs text-muted-foreground">
                {formatGeorgianMonth(month)}
              </span>
            ) : null}
          </AccordionTrigger>
          <AccordionContent className="pt-1 pb-3">
            <FieldGroup className="gap-control-gap">{children}</FieldGroup>
          </AccordionContent>
        </AccordionItem>
      </Accordion>
    </div>
  )
}
