import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import {
  IconArrowLeft,
  IconCheck,
  IconCopy,
  IconGps,
  IconPhone,
} from '@tabler/icons-react'
import { toast } from 'sonner'
import { Alert, AlertDescription } from '#/components/ui/alert'
import { Badge } from '#/components/ui/badge'
import { Button, buttonVariants } from '#/components/ui/button'
import {
  Empty,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '#/components/ui/empty'
import { Skeleton } from '#/components/ui/skeleton'
import { InfoPopover } from '#/components/common/info-popover'
import { GpsDeviceDiagnostics } from '../components/gps-device-diagnostics'
import { GpsDeviceSummary } from '../components/gps-device-summary'
import { GpsHistoryFilters } from '../components/gps-history-filters'
import { GpsHistoryStats } from '../components/gps-history-stats'
import { GpsRouteWorkspace } from '../components/gps-route-workspace'
import { gpsPositionRetentionMonths } from '../gps-retention'
import { summarizeGpsActivity } from '../gps-track'
import { gpsHistoryQuery } from '../gps.queries'
import type { GpsHistory } from '../gps.queries'
import type { GpsHistorySearch } from '../gps.schemas'
import { LoadErrorAlert } from '#/components/common/load-error-alert'

function HistoryLoadingSkeleton() {
  return (
    <div
      className="flex flex-col gap-section-gap"
      role="status"
      aria-busy="true"
    >
      <span className="sr-only">მდებარეობის ისტორია იტვირთება</span>
      <div className="grid min-w-0 gap-group-gap lg:grid-cols-[minmax(0,1fr)_22rem] xl:grid-cols-[minmax(0,1fr)_24rem]">
        <Skeleton
          className="h-[28rem] rounded-2xl sm:h-[34rem] lg:h-[min(74dvh,54rem)]"
          aria-hidden="true"
        />
        <Skeleton
          className="h-80 rounded-2xl lg:h-[min(74dvh,54rem)]"
          aria-hidden="true"
        />
      </div>
      <div className="grid grid-cols-2 gap-group-gap md:grid-cols-3 xl:grid-cols-5">
        {Array.from({ length: 5 }, (_, index) => (
          <Skeleton
            key={index}
            className="h-24 rounded-2xl last:col-span-2 md:last:col-span-1"
            aria-hidden="true"
          />
        ))}
      </div>
    </div>
  )
}

function DeviceHeading({
  history,
}: {
  history: GpsHistory | null | undefined
}) {
  const [copied, setCopied] = useState(false)
  const copyDeviceId = async (reportedId: string) => {
    try {
      await navigator.clipboard.writeText(reportedId)
      setCopied(true)
      toast.success('მოწყობილობის იდენტიფიკატორი დაკოპირდა.')
      window.setTimeout(() => setCopied(false), 1800)
    } catch {
      toast.error('იდენტიფიკატორის კოპირება ვერ მოხერხდა.')
    }
  }
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-3">
      <Link
        to="/manage/gps"
        search={{}}
        className={buttonVariants({
          variant: 'outline',
          depth: 'raised',
          size: 'icon',
        })}
        aria-label="GPS მოწყობილობების სია"
      >
        <IconArrowLeft aria-hidden="true" />
      </Link>
      <div className="flex min-w-0 flex-wrap items-center gap-2.5">
        <h1 className="text-page-title min-w-0 wrap-anywhere">
          {history?.device.name ?? 'მდებარეობის ისტორია'}
        </h1>
        <InfoPopover
          label="მარშრუტის ისტორიის შენახვის ვადა"
          title="მარშრუტის ისტორიის შენახვის ვადა"
        >
          <p>
            GPS მარშრუტის წერტილები ინახება {gpsPositionRetentionMonths} თვე.
            ამის შემდეგ ისინი ავტომატურად იშლება და იმ პერიოდის მოძრაობის ნახვა
            ან დაკვრა აღარ იქნება შესაძლებელი.
          </p>
          <p>
            სამუშაო ზონებში ვიზიტები და ხელფასისთვის დათვლილი GPS დრო არ იშლება.
          </p>
        </InfoPopover>
        {history && (
          <>
            <Badge variant={history.device.enabled ? 'green' : 'secondary'}>
              {history.device.removedAt
                ? 'წაშლილია'
                : history.device.enabled
                  ? 'ჩართულია'
                  : 'გამორთულია'}
            </Badge>
            <span className="inline-flex items-center gap-1 rounded-lg border bg-card px-2 py-0.5 text-xs font-medium tabular-nums text-muted-foreground">
              <span className="sr-only">GPS მოწყობილობის იდენტიფიკატორი:</span>
              {history.device.reportedId}
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                aria-label="იდენტიფიკატორის კოპირება"
                title="იდენტიფიკატორის კოპირება"
                onClick={() => {
                  void copyDeviceId(history.device.reportedId)
                }}
              >
                {copied ? (
                  <IconCheck aria-hidden="true" />
                ) : (
                  <IconCopy aria-hidden="true" />
                )}
              </Button>
            </span>
            <Badge variant="outline">JT808</Badge>
            {history.device.phone && (
              <span className="inline-flex items-center gap-1.5 rounded-lg border bg-card px-2 py-0.5 text-xs font-medium tabular-nums text-muted-foreground">
                <IconPhone className="size-3.5 shrink-0" aria-hidden="true" />
                <span className="sr-only">ტელეფონის ნომერი:</span>
                {history.device.phone}
              </span>
            )}
          </>
        )}
      </div>
    </div>
  )
}

function HistoryContent({
  actorId,
  deviceId,
  history,
  search,
}: {
  actorId: string
  deviceId: string
  history: GpsHistory
  search: GpsHistorySearch
}) {
  const summary = summarizeGpsActivity(history.track, search.minStop * 60_000)
  const withDay = search.from !== search.to
  return (
    <>
      {history.truncated && (
        <Alert variant="warning">
          <AlertDescription>
            პერიოდში ძალიან ბევრი ჩანაწერია. რუკა, დაკვრა და მაჩვენებლები
            მოიცავს მხოლოდ ბოლო მონაკვეთს. აირჩიეთ უფრო მოკლე პერიოდი.
          </AlertDescription>
        </Alert>
      )}
      <GpsRouteWorkspace
        key={`${deviceId}:${search.from}:${search.to}:${search.minStop}`}
        track={history.track}
        activities={summary.activities}
        withDay={withDay}
        deviceName={history.device.name}
      />
      <GpsHistoryStats
        summary={summary}
        total={history.total}
        invalid={history.invalid}
      />
      <section
        aria-label="მოწყობილობის სტატუსი და დიაგნოსტიკა"
        className="grid min-w-0 items-start gap-group-gap md:grid-cols-2"
      >
        <GpsDeviceSummary
          device={history.device}
          latestFix={history.latestFix}
          battery={history.battery}
        />
        <GpsDeviceDiagnostics
          actorId={actorId}
          deviceId={deviceId}
          deviceName={history.device.name}
        />
      </section>
    </>
  )
}

export function GpsHistoryPage({
  actorId,
  deviceId,
  search,
  onSearchChange,
}: {
  actorId: string
  deviceId: string
  search: GpsHistorySearch
  onSearchChange: (search: GpsHistorySearch) => void
}) {
  const query = useQuery(gpsHistoryQuery(actorId, deviceId, search))
  const history = query.data

  return (
    <div className="flex min-w-0 flex-col gap-section-gap">
      <DeviceHeading history={history} />
      <GpsHistoryFilters search={search} onChange={onSearchChange} />

      {query.isPending ? (
        <HistoryLoadingSkeleton />
      ) : query.isError ? (
        <LoadErrorAlert
          onRetry={() => query.refetch()}
          retrying={query.isFetching}
        >
          მდებარეობის ისტორია ვერ ჩაიტვირთა. განაახლეთ გვერდი.
        </LoadErrorAlert>
      ) : history ? (
        <HistoryContent
          actorId={actorId}
          deviceId={deviceId}
          history={history}
          search={search}
        />
      ) : (
        <Empty className="rounded-2xl border bg-card shadow-card">
          <EmptyHeader>
            <EmptyMedia aria-hidden="true">
              <IconGps />
            </EmptyMedia>
            <EmptyTitle>GPS მოწყობილობა ვერ მოიძებნა.</EmptyTitle>
          </EmptyHeader>
        </Empty>
      )}
    </div>
  )
}
