import { useCallback, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, getRouteApi } from '@tanstack/react-router'
import { toast } from 'sonner'
import { IconAlertCircle, IconPlus } from '@tabler/icons-react'
import { Alert, AlertDescription } from '#/components/ui/alert'
import { Button } from '#/components/ui/button'
import { Badge } from '#/components/ui/badge'
import {
  Empty,
  EmptyContent,
  EmptyHeader,
  EmptyTitle,
} from '#/components/ui/empty'
import { Skeleton } from '#/components/ui/skeleton'
import { DataPagination } from '#/components/common/data-pagination'
import { ConfirmModalContent } from '#/components/common/confirm-modal-content'
import { useModal } from '#/hooks/use-modal'
import { hasPermission } from '#/lib/authorization/permissions'
import { attendancePayrollKey } from '../attendance-payroll.queries'
import { monthlyKey, monthlyPayrollQuery } from '../monthly.queries'
import { setMonthlyAdjustments } from '../monthly.functions'
import type { MonthlyDirectoryRow } from '../monthly.types'
import { PayrollPageHeader } from '../components/payroll-page-header'
import { MonthlyFilters } from '../components/monthly-filters'
import { MonthlyTable } from '../components/monthly-table'
import { MonthlyAdjustmentsSheet } from '../components/monthly-adjustments-sheet'

const route = getRouteApi('/_authenticated/manage/payroll/adjustments')

/** Dated bonuses, premiums, compensations and fines, one row per employee and month. */
export function PayrollAdjustmentsPage() {
  const { actor } = route.useRouteContext(),
    search = route.useSearch(),
    navigate = route.useNavigate()
  const request = { ...search, view: 'bonuses' as const }
  const query = useQuery(monthlyPayrollQuery(actor.id, request)),
    view = query.data?.ok ? query.data.value : null
  const canEdit = hasPermission(actor, 'payroll.manage')
  const { openModal } = useModal()
  const client = useQueryClient()
  const removing = useRef(false)
  const [draft, setDraft] = useState<{
      key: number
      month: string
      employee: { id: string; label: string } | null
    } | null>(null),
    [open, setOpen] = useState(false)
  const displayedMonth = view?.month
  const edit = useCallback(
    (employee: { id: string; label: string } | null) => {
      if (!displayedMonth) return
      setDraft((previous) => ({
        key: (previous?.key ?? 0) + 1,
        month: displayedMonth,
        employee,
      }))
      setOpen(true)
    },
    [displayedMonth],
  )
  const openEmployee = useCallback(
    (record: MonthlyDirectoryRow) =>
      edit({ id: record.userId, label: record.employeeName }),
    [edit],
  )
  // Lines also feed the live salaries table, which must not show stale amounts.
  const refresh = () =>
    Promise.all([
      client.invalidateQueries({ queryKey: monthlyKey(actor.id) }),
      client.invalidateQueries({ queryKey: attendancePayrollKey(actor.id) }),
    ])
  const removeAdjustments = (record: MonthlyDirectoryRow, month: string) => {
    const expectedVersion = record.version
    if (expectedVersion === null) return
    const requestId = crypto.randomUUID()
    openModal(
      <ConfirmModalContent
        confirmLabel="ამოღება"
        confirmVariant="destructive"
        submitting={removing}
        onConfirm={async () => {
          const result = await setMonthlyAdjustments({
            data: {
              month,
              userId: record.userId,
              expectedVersion,
              adjustments: [],
              requestId,
            },
          }).catch(() => {
            throw new Error('ჩანაწერების ამოღება ვერ მოხერხდა. სცადეთ ხელახლა.')
          })
          if (!result.ok) throw new Error(result.message)
          toast.success('თვის დამატებითი ჩანაწერები ამოღებულია.')
          await refresh()
          const fresh = client.getQueryData(
            monthlyPayrollQuery(actor.id, request).queryKey,
          )
          if (
            fresh?.ok &&
            search.page > 1 &&
            fresh.value.records.length === 0
          ) {
            void navigate({
              search: {
                ...search,
                page: Math.max(
                  1,
                  Math.ceil(fresh.value.total / fresh.value.pageSize),
                ),
              },
              replace: true,
              resetScroll: false,
            })
          }
          return true
        }}
      />,
      {
        title: 'თვის დამატებითი ჩანაწერების ამოღება',
        description: `ამოიღება თანამშრომლის (${record.employeeName}) არჩეული თვის ყველა ბონუსი, პრემია და ჯარიმა. ცვლილება დარჩება ისტორიაში.`,
        canClose: () => !removing.current,
      },
    )
  }
  return (
    <div className="flex min-w-0 flex-col gap-section-gap">
      <PayrollPageHeader
        actor={actor}
        active="adjustments"
        month={search.month ?? view?.month}
        title="ბონუსები, პრემიები და ჯარიმები"
      >
        {view && canEdit && !view.closed ? (
          <Button
            depth="raised"
            className="w-full sm:w-auto"
            onClick={() => edit(null)}
          >
            <IconPlus aria-hidden="true" data-icon="inline-start" />
            დამატება
          </Button>
        ) : null}
      </PayrollPageHeader>
      <div className="flex min-w-0 flex-col gap-group-gap">
        <MonthlyFilters
          search={search}
          onChange={(next) => {
            void navigate({
              search: next,
              replace: true,
              resetScroll: false,
            })
          }}
          payrollMonth={view?.month ?? search.month}
          onMonthChange={(month) => {
            void navigate({
              search: { ...search, month, page: 1 },
              resetScroll: false,
            })
          }}
        >
          {view?.closed ? (
            <Badge className="md:self-center" variant="green">
              დასრულებული თვე
            </Badge>
          ) : null}
        </MonthlyFilters>
        <div
          aria-busy={query.isPlaceholderData || undefined}
          className="flex min-w-0 flex-col gap-group-gap"
        >
          {query.isPending ? (
            <div
              role="status"
              aria-label="დამატებითი ჩანაწერები იტვირთება"
              aria-busy="true"
            >
              <Skeleton className="h-80 rounded-2xl" aria-hidden="true" />
            </div>
          ) : !view ? (
            <Alert variant="destructive">
              <IconAlertCircle aria-hidden="true" />
              <AlertDescription>
                {query.data && !query.data.ok
                  ? query.data.message
                  : 'ჩანაწერები ვერ ჩაიტვირთა. განაახლეთ გვერდი.'}
              </AlertDescription>
            </Alert>
          ) : (
            <div className="min-w-0 overflow-hidden rounded-2xl border bg-card shadow-card">
              {view.records.length ? (
                <MonthlyTable
                  records={view.records}
                  adjustmentActions={
                    canEdit && !view.closed
                      ? {
                          actorId: actor.id,
                          onRemove: (record) =>
                            removeAdjustments(record, view.month),
                        }
                      : undefined
                  }
                  onOpen={openEmployee}
                />
              ) : (
                <div className="p-3.5 md:p-5">
                  <Empty className="rounded-xl border border-dashed bg-muted/20 py-10">
                    <EmptyHeader>
                      <EmptyTitle>
                        {search.q
                          ? 'შესაბამისი ჩანაწერი არ მოიძებნა'
                          : 'ამ თვეში დამატებითი ჩანაწერები ჯერ არ არის'}
                      </EmptyTitle>
                      {search.q ? (
                        <EmptyContent>შეცვალეთ ძიების პირობა.</EmptyContent>
                      ) : null}
                    </EmptyHeader>
                  </Empty>
                </div>
              )}
              <div className="border-t px-3.5 py-3 md:px-5">
                <DataPagination
                  page={search.page}
                  total={view.total}
                  pageSize={view.pageSize}
                  renderLink={(page) => (
                    <Link
                      to="/manage/payroll/adjustments"
                      search={{ ...search, page }}
                      resetScroll={false}
                    />
                  )}
                />
              </div>
            </div>
          )}
        </div>
      </div>
      {draft ? (
        <MonthlyAdjustmentsSheet
          key={draft.key}
          actorId={actor.id}
          month={draft.month}
          initialEmployee={draft.employee}
          canEdit={canEdit}
          open={open}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </div>
  )
}
