import { IconWallet } from '@tabler/icons-react'
import { Badge } from '#/components/ui/badge'
import { Card, CardContent } from '#/components/ui/card'
import {
  formatSalary,
  salaryBasisLabels,
  salaryKindLabels,
} from '#/features/payroll/salary.presentation'
import type { MonthlySource } from '#/features/payroll/monthly.types'

/** The salary agreement this month's record is calculated from. */
export function SalarySourceCard({ source }: { source: MonthlySource }) {
  return (
    <Card className="rounded-2xl bg-muted/25 py-4 shadow-card">
      <CardContent className="flex min-w-0 items-start gap-3">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
          <IconWallet className="size-5" aria-hidden="true" />
        </span>
        <div className="flex min-w-0 flex-col gap-1.5">
          <p className="flex flex-wrap items-baseline gap-x-2">
            <span className="text-metric tabular-nums">
              {formatSalary(source.salary)}
            </span>
            <span className="text-caption">
              {source.salary.kind === 'monthly' ? 'თვეში' : 'საათში'}
            </span>
          </p>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <Badge variant="secondary">
              {salaryKindLabels[source.salary.kind]}
            </Badge>
            <span className="text-caption">
              {salaryBasisLabels[source.salary.amountBasis]}
            </span>
          </div>
        </div>
      </CardContent>
    </Card>
  )
}
