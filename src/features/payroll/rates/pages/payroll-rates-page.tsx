import {
  IconAlertCircle,
  IconAlertTriangle,
  IconLock,
} from '@tabler/icons-react'
import { useQuery } from '@tanstack/react-query'
import { getRouteApi } from '@tanstack/react-router'
import { Alert, AlertDescription } from '#/components/ui/alert'
import { Badge } from '#/components/ui/badge'
import { Button } from '#/components/ui/button'
import { Skeleton } from '#/components/ui/skeleton'
import { PayrollPageHeader } from '../../components/payroll-page-header'
import { PayrollRatesEditor } from '../components/payroll-rates-editor'
import { RatesHistoryCard } from '../components/rates-history-card'
import { RatesStatusPanel } from '../components/rates-status-panel'
import { payrollRatesQuery } from '../payroll-rates.queries'

const route = getRouteApi('/_authenticated/manage/payroll/rates')

export function PayrollRatesPage() {
  const { actor } = route.useRouteContext()
  const { historyPage } = route.useSearch()
  const query = useQuery(payrollRatesQuery(actor.id))
  const view = query.data
  return (
    <div className="flex w-full min-w-0 flex-col gap-section-gap">
      <PayrollPageHeader
        actor={actor}
        active="rates"
        title="ანაზღაურების წესები"
      >
        {view && !view.canEdit ? (
          <Badge variant="secondary">
            <IconLock data-icon="inline-start" aria-hidden="true" />
            მხოლოდ ნახვა
          </Badge>
        ) : null}
      </PayrollPageHeader>
      {query.isError && !view ? (
        <Alert variant="destructive">
          <IconAlertCircle aria-hidden="true" />
          <AlertDescription className="flex flex-wrap items-center justify-between gap-3">
            წესები ვერ ჩაიტვირთა. გადაამოწმეთ წვდომა და განაახლეთ გვერდი.
            <Button
              variant="outline"
              depth="raised"
              onClick={() => void query.refetch()}
            >
              ხელახლა ცდა
            </Button>
          </AlertDescription>
        </Alert>
      ) : !view ? (
        <PayrollRatesSkeleton />
      ) : (
        <>
          {query.isError ? (
            <Alert variant="warning" role="status">
              <IconAlertTriangle aria-hidden="true" />
              <AlertDescription>
                წესების განახლება ვერ მოხერხდა. ნაჩვენებია ბოლოს ჩატვირთული
                მონაცემები.
              </AlertDescription>
            </Alert>
          ) : null}
          <div className="grid min-w-0 items-start gap-section-gap xl:grid-cols-[minmax(0,1fr)_22rem]">
            <div className="flex min-w-0 flex-col gap-section-gap">
              {view.canEdit ? (
                // Remount after every saved event so the form starts from the newest rules.
                <PayrollRatesEditor
                  key={`${actor.id}:${view.latestVersion}`}
                  actorId={actor.id}
                  view={view}
                />
              ) : null}
              <RatesHistoryCard actorId={actor.id} page={historyPage} />
            </div>
            <aside
              aria-label="მოქმედი და დაგეგმილი წესები"
              className="min-w-0 xl:sticky xl:top-4 xl:order-none order-first"
            >
              <RatesStatusPanel actorId={actor.id} view={view} />
            </aside>
          </div>
        </>
      )}
    </div>
  )
}

function PayrollRatesSkeleton() {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="ანაზღაურების წესები იტვირთება"
      className="grid items-start gap-section-gap xl:grid-cols-[minmax(0,1fr)_22rem]"
    >
      <div className="flex flex-col gap-group-gap">
        <Skeleton aria-hidden="true" className="h-80 rounded-2xl" />
        <Skeleton aria-hidden="true" className="h-56 rounded-2xl" />
      </div>
      <Skeleton aria-hidden="true" className="h-96 rounded-2xl" />
    </div>
  )
}
