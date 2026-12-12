import { IconCalendarClock, IconPercentage } from '@tabler/icons-react'
import { useQuery } from '@tanstack/react-query'
import { Alert, AlertDescription, AlertTitle } from '#/components/ui/alert'
import { Skeleton } from '#/components/ui/skeleton'
import { rateDifferences, startsFromLabel } from '../payroll-rates.presentation'
import { ownPayrollRatesQuery } from '../payroll-rates.queries'
import { RateRulesSummary } from './rate-rules-summary'
import { RulesCard } from './rules-card'
import type { SalaryTerm } from '../../salary.types'
import { LoadErrorAlert } from '#/components/common/load-error-alert'

/**
 * The company pay rules that apply to the employee's own salary type, plus a notice when a
 * change is already scheduled. Authors and reasons stay in the management history.
 */
export function OwnPayrollRatesCard({
  actorId,
  salaryKind,
}: {
  actorId: string
  salaryKind: SalaryTerm['kind']
}) {
  const query = useQuery(ownPayrollRatesQuery(actorId))
  if (query.isPending)
    return (
      <div
        role="status"
        aria-busy="true"
        aria-label="ანაზღაურების წესები იტვირთება"
      >
        <Skeleton aria-hidden="true" className="h-56 rounded-2xl" />
      </div>
    )
  if (!query.data)
    return (
      <LoadErrorAlert
        onRetry={() => query.refetch()}
        retrying={query.isFetching}
      >
        ანაზღაურების წესები ვერ ჩაიტვირთა.
      </LoadErrorAlert>
    )
  const { current, upcoming } = query.data
  const changes = upcoming
    ? rateDifferences(current, upcoming.rules, salaryKind)
    : []
  return (
    <RulesCard
      icon={IconPercentage}
      title="ანაზღაურების წესები"
      contentClassName="flex flex-col gap-4 px-5 py-4"
    >
      <p className="text-caption text-muted-foreground">
        {salaryKind === 'hourly'
          ? 'დანამატი ემატება საათობრივ ტარიფს. ერთ საათზე მოქმედებს მხოლოდ ერთი დანამატი: ჯერ დასვენების დღე, შემდეგ დღის მონაკვეთი.'
          : 'დასვენების დღის ბონუსი და ზეგანაკვეთური სამუშაო ხელფასს ემატება HR-ის დადასტურების შემდეგ. დასვენების დღის ბონუსი ითვლება, თუ ის თქვენი ხელფასისთვის ჩართულია.'}
      </p>
      <RateRulesSummary
        rules={current}
        audience={salaryKind}
        showReviewLimits={false}
      />
      {upcoming && changes.length > 0 ? (
        <Alert variant="info">
          <IconCalendarClock aria-hidden="true" />
          <AlertTitle>
            {startsFromLabel(upcoming.effectiveMonth)} წესები იცვლება
          </AlertTitle>
          <AlertDescription>
            <ul className="flex flex-col gap-0.5 tabular-nums">
              {changes.map((change) => (
                <li key={change.label}>
                  {change.label}: {change.before} → {change.after}
                </li>
              ))}
            </ul>
          </AlertDescription>
        </Alert>
      ) : null}
    </RulesCard>
  )
}
