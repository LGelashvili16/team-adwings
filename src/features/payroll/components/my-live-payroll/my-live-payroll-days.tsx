import { useState } from 'react'
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '#/components/ui/accordion'
import { Badge } from '#/components/ui/badge'
import { WorkedDayCard } from '../attendance-payroll-review/sheet/entries/worked-day-card'
import type { MyLivePayroll } from '../../live-payroll.types'

/**
 * Where the attendance-based amounts came from, one card per worked day. Closed by default so
 * the totals stay the first thing the employee reads.
 */
export function MyLivePayrollDays({ view }: { view: MyLivePayroll }) {
  const [open, setOpen] = useState(false)

  return (
    <Accordion
      value={open ? ['days'] : []}
      onValueChange={(values) => setOpen(values.includes('days'))}
      className="rounded-xl border"
    >
      <AccordionItem value="days">
        <AccordionTrigger className="items-center px-4 py-3 hover:bg-muted/35 hover:no-underline focus-visible:ring-inset">
          <span className="flex min-w-0 items-center gap-control-gap pr-3">
            სამუშაო დღეები
            <Badge variant="secondary" className="tabular-nums">
              {view.days.length}
            </Badge>
          </span>
        </AccordionTrigger>
        <AccordionContent className="px-4 pt-1 pb-4">
          {view.days.length === 0 ? (
            <p className="text-muted-foreground">
              ამ პერიოდში სამუშაო დრო არ არის დაფიქსირებული.
            </p>
          ) : (
            <ol className="grid grid-cols-1 gap-control-gap lg:grid-cols-2">
              {view.days.map((day) => (
                <li key={day.date} className="min-w-0">
                  <WorkedDayCard
                    day={day}
                    rates={view.rates}
                    salaryKind={day.salaryKind ?? view.salaryKind}
                    autoRestDayBonusEnabled={view.autoRestDayBonusEnabled}
                    personal
                  />
                </li>
              ))}
            </ol>
          )}
        </AccordionContent>
      </AccordionItem>
    </Accordion>
  )
}
