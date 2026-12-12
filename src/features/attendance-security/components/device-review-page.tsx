import { deviceReviewOptions } from '../attendance-security.queries'
import { useDeviceCacheRealtime } from '../hooks/use-device-realtime'
import { AttendanceSecurityProvider } from '../providers/attendance-security-provider'
import type { readDeviceRequests } from '../attendance-security.functions'
import { DeviceFilters } from './device-filters'
import { useMemo, useRef, useState } from 'react'
import { getRouteApi, Link } from '@tanstack/react-router'
import {
  useQuery,
  useQueryClient,
  keepPreviousData,
} from '@tanstack/react-query'
import { useForm } from '@tanstack/react-form'
import {
  createColumnHelper,
  tableFeatures,
  useTable,
} from '@tanstack/react-table'
import { IconShieldCheck } from '@tabler/icons-react'
import { toast } from 'sonner'
import type { z } from 'zod'
import { reviewAttendanceDevice } from '../attendance-security.functions'
import {
  deviceDecisionSchema,
  securityListSchema,
} from '../attendance-security.schemas'
import { Alert, AlertDescription } from '#/components/ui/alert'
import { Button } from '#/components/ui/button'
import { Badge } from '#/components/ui/badge'
import { FieldGroup } from '#/components/ui/field'
import { Tabs, TabsList, TabsTrigger } from '#/components/ui/tabs'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '#/components/ui/dialog'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '#/components/ui/table'
import { Skeleton } from '#/components/ui/skeleton'
import { DataPagination } from '#/components/common/data-pagination'
import { DeviceState, SecuritySubmit } from './security-controls'
import { formatAttendanceDateTime } from '#/features/attendance/attendance.rules'
import { LoadErrorAlert } from '#/components/common/load-error-alert'

const route = getRouteApi('/_authenticated/manage/devices')
type Device = Extract<
  Awaited<ReturnType<typeof readDeviceRequests>>,
  { ok: true }
>['value']['items'][number]
const features = tableFeatures({})
const helper = createColumnHelper<typeof features, Device>()
const empty: Device[] = []
export function DeviceReviewPage() {
  const { actor } = route.useRouteContext()
  return (
    <AttendanceSecurityProvider key={actor.id}>
      <DeviceReviewWorkspace />
    </AttendanceSecurityProvider>
  )
}

function DeviceReviewWorkspace() {
  const { actor } = route.useRouteContext()
  useDeviceCacheRealtime(actor.id)
  const search = route.useSearch()
  const navigate = route.useNavigate()
  const [selection, setSelection] = useState<{
    device: Device
    decision: z.infer<typeof deviceDecisionSchema>['decision']
  } | null>(null)
  const dialogRef = useRef<HTMLDivElement>(null)
  const query = useQuery({
    ...deviceReviewOptions(actor.id, search),
    placeholderData: keepPreviousData,
  })
  const result = query.data?.ok ? query.data.value : null
  const columns = useMemo(
    () =>
      helper.columns([
        helper.accessor('userName', {
          header: 'თანამშრომელი',
          cell: ({ row }) => (
            <span className="font-medium text-foreground">
              {row.original.userName}
            </span>
          ),
        }),
        helper.display({
          id: 'type',
          header: 'ტიპი',
          cell: ({ row }) => (
            <div className="flex flex-col items-start gap-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge
                  variant={
                    result?.passkeyRequired
                      ? 'purple'
                      : result?.browserApprovalRequired === false
                        ? 'secondary'
                        : 'blue'
                  }
                >
                  {result?.passkeyRequired
                    ? 'Token + Passkey'
                    : result?.browserApprovalRequired === false
                      ? 'გამორთულია'
                      : 'Token'}
                </Badge>
                <DeviceState state={row.original.state} />
              </div>
              <span className="text-caption">{row.original.name}</span>
            </div>
          ),
        }),
        ...(result?.passkeyRequired
          ? [
              helper.display({
                id: 'verification',
                header: 'დადასტურების გასაღები',
                cell: ({ row }) =>
                  row.original.hasPasskey
                    ? row.original.backedUp
                      ? 'დამატებულია · სინქრონიზებული'
                      : 'დამატებულია'
                    : 'არ არის დამატებული',
              }),
            ]
          : []),
        ...(result?.canViewIp
          ? [
              helper.accessor('requestedIp', {
                header: 'მოთხოვნის IP',
                cell: ({ row }) => row.original.requestedIp ?? 'უცნობია',
              }),
            ]
          : []),
        helper.accessor('createdAt', {
          header: 'მოთხოვნის დრო',
          cell: ({ row }) => {
            const formatted = formatAttendanceDateTime(
              row.original.createdAt,
              result?.timezone ?? 'Asia/Tbilisi',
            )
            const splitIndex = formatted.lastIndexOf(', ')
            if (splitIndex === -1) return formatted
            return (
              <div className="flex flex-col gap-0.5 tabular-nums">
                <span>{formatted.slice(0, splitIndex)}</span>
                <span className="text-caption">
                  {formatted.slice(splitIndex + 2)}
                </span>
              </div>
            )
          },
        }),
        helper.display({
          id: 'reviewer',
          header: 'გადაწყვეტილება მიიღო',
          cell: ({ row }) =>
            row.original.reviewedAt ? (
              <div className="flex flex-col gap-1">
                <span>{row.original.reviewedByName ?? 'უცნობია'}</span>
                <span className="text-xs text-muted-foreground">
                  {formatAttendanceDateTime(
                    row.original.reviewedAt,
                    result?.timezone ?? 'Asia/Tbilisi',
                  )}
                </span>
              </div>
            ) : (
              <span className="text-muted-foreground">
                გადაწყვეტილება მოლოდინშია
              </span>
            ),
        }),
        helper.display({
          id: 'actions',
          header: 'მოქმედება',
          cell: ({ row }) =>
            row.original.userId === actor.id &&
            (!result?.canApproveOwn || row.original.state !== 'pending') ? (
              <span className="text-caption">საკუთარი მოთხოვნა</span>
            ) : row.original.state === 'pending' ? (
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  depth="raised"
                  onClick={() =>
                    setSelection({
                      device: row.original,
                      decision: 'approved',
                    })
                  }
                >
                  {row.original.userId === actor.id
                    ? 'საკუთარი მოწყობილობის დადასტურება'
                    : 'დადასტურება'}
                </Button>
                {row.original.userId !== actor.id ? (
                  <Button
                    size="sm"
                    variant="outline"
                    depth="raised"
                    onClick={() =>
                      setSelection({
                        device: row.original,
                        decision: 'rejected',
                      })
                    }
                  >
                    უარყოფა
                  </Button>
                ) : null}
              </div>
            ) : row.original.state === 'approved' ? (
              <Button
                size="sm"
                variant="destructive"
                depth="raised"
                onClick={() =>
                  setSelection({
                    device: row.original,
                    decision: 'revoked',
                  })
                }
              >
                გაუქმება
              </Button>
            ) : null,
        }),
      ]),
    [
      actor.id,
      result?.timezone,
      result?.browserApprovalRequired,
      result?.passkeyRequired,
      result?.canApproveOwn,
      result?.canViewIp,
    ],
  )
  const table = useTable({
    features,
    columns,
    data: result?.items ?? empty,
    getRowId: (row) => row.id,
  })
  return (
    <section className="flex min-w-0 flex-col gap-section-gap">
      <h1 className="text-page-title">დასწრების მოწყობილობები</h1>
      <Tabs
        value={search.state}
        onValueChange={(state) => {
          const next = securityListSchema.safeParse({
            ...search,
            state,
            page: 1,
          })
          if (next.success) void navigate({ search: next.data })
        }}
        className="min-w-0"
      >
        <div className="-my-1 flex max-w-full overflow-x-auto overflow-y-hidden py-1">
          <TabsList size="page" aria-label="მოწყობილობების სტატუსი">
            <TabsTrigger value="all">ყველა</TabsTrigger>
            <TabsTrigger value="pending">დასადასტურებელი</TabsTrigger>
            <TabsTrigger value="approved">აქტიური</TabsTrigger>
            <TabsTrigger value="revoked">გაუქმებული</TabsTrigger>
            <TabsTrigger value="rejected">უარყოფილი</TabsTrigger>
          </TabsList>
        </div>
      </Tabs>
      <div className="flex min-w-0 flex-col gap-group-gap">
        <DeviceFilters
          showState={false}
          search={search}
          onChange={(next) => {
            void navigate({ search: next })
          }}
        />
        {query.isPending ? (
          <div
            role="status"
            aria-busy="true"
            aria-label="მოწყობილობები იტვირთება"
          >
            <Skeleton
              className="h-72 rounded-2xl motion-reduce:animate-none"
              aria-hidden="true"
            />
          </div>
        ) : !result ? (
          <LoadErrorAlert
            onRetry={() => query.refetch()}
            retrying={query.isFetching}
          >
            მოწყობილობების სია ვერ ჩაიტვირთა.
          </LoadErrorAlert>
        ) : (
          <div
            className="min-w-0 overflow-hidden rounded-2xl border bg-card shadow-card"
            aria-busy={query.isFetching}
          >
            <Table>
              <TableHeader className="bg-muted/40">
                {table.getHeaderGroups().map((group) => (
                  <TableRow key={group.id}>
                    {group.headers.map((header) => (
                      <TableHead
                        key={header.id}
                        className="h-10 px-4 text-xs md:h-11 md:text-sm"
                      >
                        <table.FlexRender header={header} />
                      </TableHead>
                    ))}
                  </TableRow>
                ))}
              </TableHeader>
              <TableBody>
                {table.getRowModel().rows.map((row) => (
                  <TableRow key={row.id}>
                    {row.getAllCells().map((cell) => (
                      <TableCell
                        key={cell.id}
                        className="px-4 py-2.5 text-xs md:py-3.5 md:text-sm"
                      >
                        <table.FlexRender cell={cell} />
                      </TableCell>
                    ))}
                  </TableRow>
                ))}
                {!result.items.length ? (
                  <TableRow>
                    <TableCell
                      colSpan={columns.length}
                      className="p-8 text-center text-muted-foreground"
                    >
                      შესაბამისი მოწყობილობები არ მოიძებნა.
                    </TableCell>
                  </TableRow>
                ) : null}
              </TableBody>
            </Table>
            <div className="border-t px-4 py-3 md:py-4">
              <DataPagination
                page={search.page}
                total={result.total}
                pageSize={result.pageSize}
                renderLink={(page) => (
                  <Link to="/manage/devices" search={{ ...search, page }} />
                )}
              />
            </div>
          </div>
        )}
      </div>
      <Dialog
        open={Boolean(selection)}
        onOpenChange={(open) => {
          if (!open) setSelection(null)
        }}
      >
        <DialogContent
          ref={dialogRef}
          initialFocus={dialogRef}
          aria-describedby={undefined}
          className="rounded-2xl shadow-popover outline-none sm:max-w-md"
        >
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2.5 text-card-title">
              <span className="flex size-8 shrink-0 items-center justify-center rounded-xl border border-border/60 bg-muted/70 text-muted-foreground">
                <IconShieldCheck className="size-4" aria-hidden="true" />
              </span>
              მოწყობილობის სტატუსის შეცვლა
            </DialogTitle>
          </DialogHeader>
          {selection ? (
            <DeviceDecision
              key={`${selection.device.id}:${selection.decision}`}
              selection={selection}
              onDone={() => setSelection(null)}
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </section>
  )
}
function DeviceDecision({
  selection,
  onDone,
}: {
  selection: {
    device: Device
    decision: z.infer<typeof deviceDecisionSchema>['decision']
  }
  onDone: () => void
}) {
  const client = useQueryClient()
  const [message, setMessage] = useState('')
  const form = useForm({
    defaultValues: {
      id: selection.device.id,
      revision: selection.device.revision,
      decision: selection.decision,
    },
    validators: { onSubmit: deviceDecisionSchema },
    onSubmit: async ({ value }) => {
      const result = await reviewAttendanceDevice({ data: value }).catch(
        () => null,
      )
      if (!result?.ok) {
        const text = result?.message ?? 'მოწყობილობის სტატუსი ვერ შეიცვალა.'
        setMessage(text)
        toast.error(text)
        return
      }
      toast.success('მოწყობილობის სტატუსი შეცვლილია.')
      await client.invalidateQueries({ queryKey: ['attendance-security'] })
      onDone()
    },
  })
  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault()
        void form.handleSubmit()
      }}
    >
      <FieldGroup className="gap-4">
        <div className="rounded-xl border border-border/60 bg-muted/25 px-3.5 py-2.5 text-sm font-medium">
          {selection.device.userName} · {selection.device.name}
        </div>
        {selection.decision === 'revoked' ? (
          <Alert variant="warning" role="note">
            <AlertDescription>
              გაუქმების შემდეგ ამ მოწყობილობიდან შესვლა და გასვლა შეიზღუდება.
            </AlertDescription>
          </Alert>
        ) : null}
        {message ? (
          <Alert variant="destructive">
            <AlertDescription>{message}</AlertDescription>
          </Alert>
        ) : null}
        <DialogFooter>
          <form.Subscribe selector={(s) => s.isSubmitting}>
            {(pending) => (
              <>
                <Button
                  type="button"
                  variant="outline"
                  depth="raised"
                  className="w-full sm:w-auto"
                  disabled={pending}
                  onClick={onDone}
                >
                  გაუქმება
                </Button>
                <SecuritySubmit pending={pending}>
                  გადაწყვეტილების შენახვა
                </SecuritySubmit>
              </>
            )}
          </form.Subscribe>
        </DialogFooter>
      </FieldGroup>
    </form>
  )
}
