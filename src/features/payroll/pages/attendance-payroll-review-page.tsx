import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link, getRouteApi } from '@tanstack/react-router'
import {
  createColumnHelper,
  tableFeatures,
  useTable,
} from '@tanstack/react-table'
import { IconAlertCircle, IconSearch } from '@tabler/icons-react'
import { Alert, AlertDescription } from '#/components/ui/alert'
import { Avatar, AvatarFallback } from '#/components/ui/avatar'
import { Badge } from '#/components/ui/badge'
import { Button } from '#/components/ui/button'
import { Empty, EmptyContent, EmptyHeader, EmptyTitle } from '#/components/ui/empty'
import { Field, FieldLabel } from '#/components/ui/field'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from '#/components/ui/input-group'
import { Label } from '#/components/ui/label'
import { Skeleton } from '#/components/ui/skeleton'
import { Switch } from '#/components/ui/switch'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '#/components/ui/table'
import { DataPagination } from '#/components/common/data-pagination'
import { accountInitials } from '#/features/access/access.presentation'
import { formatWorkedTime } from '#/features/attendance/attendance.rules'
import { PayrollPageHeader } from '../components/payroll-page-header'
import { PayrollMonthControl } from '../components/payroll-month-control'
import { AttendancePayrollReviewSheet } from '../components/attendance-payroll-review-sheet'
import { attendancePayrollReviewQuery } from '../attendance-payroll.queries'
import { formatSalary, salaryKindLabels } from '../salary.presentation'
import type { AttendancePayrollReviewRow } from '../attendance-payroll.types'

const route = getRouteApi('/_authenticated/manage/payroll/review')
const features = tableFeatures({})
const helper = createColumnHelper<typeof features, AttendancePayrollReviewRow>()

export function AttendancePayrollReviewPage() {
  const { actor } = route.useRouteContext()
  const search = route.useSearch()
  const navigate = route.useNavigate()
  const [searchDraft, setSearchDraft] = useState(search.q)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const [selected, setSelected] = useState<{
    key: number
    month: string
    userId: string
    employeeName: string
  } | null>(null)
  const [sheetOpen, setSheetOpen] = useState(false)

  useEffect(() => {
    // Sync URL back/forward query state into the local debounced search input.
    setSearchDraft(search.q)
  }, [search.q])

  useEffect(() => {
    // Debounce search text into validated URL search parameters without flooding history.
    if (searchDraft === search.q) return
    const timer = window.setTimeout(() => {
      void navigate({
        search: { ...search, q: searchDraft, page: 1 },
        replace: true,
        resetScroll: false,
      })
    }, 300)
    return () => window.clearTimeout(timer)
  }, [searchDraft, search, navigate])

  const query = useQuery(attendancePayrollReviewQuery(actor.id, search))
  const view = query.data?.ok ? query.data.value : null
  const displayedMonth = view?.month ?? search.month

  const openEmployee = useCallback(
    (row: AttendancePayrollReviewRow, trigger?: HTMLButtonElement) => {
      if (!view) return
      triggerRef.current = trigger ?? null
      setSelected((prev) => ({
        key: (prev?.key ?? 0) + 1,
        month: view.month,
        userId: row.userId,
        employeeName: row.employeeName,
      }))
      setSheetOpen(true)
    },
    [view],
  )

  const columns = useMemo(
    () =>
      helper.columns([
        helper.display({
          id: 'employee',
          header: 'თანამშრომელი',
          cell: ({ row: { original: r } }) => (
            <div className="flex min-w-40 items-center gap-3">
              <Avatar aria-hidden="true">
                <AvatarFallback>
                  {accountInitials(r.employeeName)}
                </AvatarFallback>
              </Avatar>
              <div className="flex min-w-0 flex-col items-start gap-1">
                <Button
                  variant="link"
                  className="h-auto justify-start p-0 whitespace-normal text-left"
                  aria-haspopup="dialog"
                  onClick={(event) => openEmployee(r, event.currentTarget)}
                >
                  {r.employeeName}
                </Button>
                {r.hasMixedSalaryKinds ? (
                  <Badge variant="outline">შერეული (ფიქს. + საათ.)</Badge>
                ) : r.salaryKind ? (
                  <Badge variant="outline">
                    {r.salaryKind === 'monthly'
                      ? 'ყოველთვიური'
                      : salaryKindLabels[r.salaryKind]}
                  </Badge>
                ) : null}
              </div>
            </div>
          ),
        }),
        helper.display({
          id: 'status',
          header: 'სტატუსი',
          cell: ({ row: { original: r } }) =>
            r.needsReviewCount > 0 ? (
              <Badge variant="yellow">
                გადასამოწმებელია ({r.needsReviewCount})
              </Badge>
            ) : r.totalItems > 0 ? (
              <Badge variant="green">მზადაა ({r.totalItems})</Badge>
            ) : (
              <Badge variant="secondary">ჩანაწერები არ არის</Badge>
            ),
        }),
        helper.display({
          id: 'restDay',
          header: 'დასვენების დღის წესები',
          cell: ({ row: { original: r } }) => (
            <div className="flex flex-wrap gap-1.5">
              <Badge variant={r.restDayClockInAllowed ? 'secondary' : 'orange'}>
                შესვლა: {r.restDayClockInAllowed ? 'ჩართ.' : 'გამორთ.'}
              </Badge>
              {r.salaryKind === 'monthly' ? (
                <Badge
                  variant={r.autoRestDayBonusEnabled ? 'green' : 'secondary'}
                >
                  ბონუსი: {r.autoRestDayBonusEnabled ? 'ჩართ.' : 'გამორთ.'}
                </Badge>
              ) : r.salaryKind === 'hourly' ? (
                <Badge variant="green">დასვენების დღე: +30%</Badge>
              ) : null}
            </div>
          ),
        }),
        helper.accessor('autoBonusMinor', {
          header: 'ავტომატური ბონუსი',
          cell: ({ getValue }) => (
            <span className="tabular-nums">
              {formatSalary({ amountMinor: getValue() })}
            </span>
          ),
        }),
        helper.accessor('hourlyCalculatedMinor', {
          header: 'საათობრივი დარიცხვა',
          cell: ({ getValue, row: { original: r } }) => (
            <div className="flex flex-col tabular-nums">
              <span>{formatSalary({ amountMinor: getValue() })}</span>
              {r.hourlyPayableSeconds > 0 ? (
                <span className="text-xs text-muted-foreground">
                  {formatWorkedTime(r.hourlyPayableSeconds)}
                </span>
              ) : null}
            </div>
          ),
        }),
      ]),
    [openEmployee],
  )

  const data: AttendancePayrollReviewRow[] = view?.records ?? []
  const table = useTable({
    features,
    data,
    columns,
    getRowId: (record) => record.userId,
  })

  return (
    <div className="flex min-w-0 flex-col gap-6">
      <PayrollPageHeader
        actor={actor}
        active="review"
        month={displayedMonth}
        title="დასწრებით გამოთვლები"
      />
      <div className="flex min-w-0 flex-col gap-2">
        <form
          aria-label="დასწრებით გამოთვლების ფილტრები"
          className="flex min-w-0 flex-col gap-2 md:-m-1 md:flex-row md:flex-wrap md:items-center md:p-1"
          noValidate
          onSubmit={(event) => {
            event.preventDefault()
            if (searchDraft === search.q) return
            void navigate({
              search: { ...search, q: searchDraft, page: 1 },
              replace: true,
              resetScroll: false,
            })
          }}
        >
          <Field className="min-w-0 md:w-72 md:min-w-44">
            <FieldLabel htmlFor="review-search" className="sr-only">
              თანამშრომლის ძიება
            </FieldLabel>
            <InputGroup className="h-11 rounded-full px-1 md:h-9">
              <InputGroupAddon>
                <IconSearch aria-hidden="true" />
              </InputGroupAddon>
              <InputGroupInput
                id="review-search"
                type="search"
                className="h-full"
                placeholder="ძიება სახელით ან მომხმარებლით"
                maxLength={100}
                value={searchDraft}
                onChange={(event) => setSearchDraft(event.target.value)}
              />
            </InputGroup>
          </Field>
          {displayedMonth ? (
            <PayrollMonthControl
              month={displayedMonth}
              onChange={(month) =>
                void navigate({
                  search: { ...search, month, page: 1 },
                  resetScroll: false,
                })
              }
            />
          ) : (
            <Skeleton
              className="h-11 w-full rounded-full md:h-9 md:w-36"
              aria-hidden="true"
            />
          )}
          <div className="inline-flex h-11 w-full items-center gap-2.5 rounded-full border border-input bg-white px-3.5 transition-colors hover:bg-muted/50 has-[:focus-visible]:border-ring has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring/50 dark:bg-input/30 dark:shadow-control-raised dark:hover:bg-input/50 md:h-9 md:w-auto">
            <Switch
              id="only-flagged-filter"
              size="sm"
              checked={search.onlyFlagged}
              onCheckedChange={(checked) =>
                void navigate({
                  search: { ...search, onlyFlagged: checked, page: 1 },
                  resetScroll: false,
                })
              }
            />
            <Label
              htmlFor="only-flagged-filter"
              className="cursor-pointer text-sm font-normal whitespace-nowrap"
            >
              მხოლოდ გადასამოწმებელი
            </Label>
          </div>
        </form>
        {query.isPending ? (
          <div
            role="status"
            aria-busy="true"
            aria-label="დასწრებით გამოთვლები იტვირთება"
          >
            <Skeleton className="h-80 rounded-xl" aria-hidden="true" />
          </div>
        ) : !view ? (
          <Alert variant="destructive">
            <IconAlertCircle aria-hidden="true" />
            <AlertDescription>
              {query.data && !query.data.ok
                ? query.data.message
                : 'გამოთვლები ვერ ჩაიტვირთა. განაახლეთ გვერდი.'}
            </AlertDescription>
          </Alert>
        ) : (
          <div className="flex flex-col gap-4">
            {view.records.length > 0 ? (
              <div className="min-w-0 overflow-hidden rounded-xl border bg-card">
                <Table>
                  <TableHeader>
                    {table.getHeaderGroups().map((headerGroup) => (
                      <TableRow key={headerGroup.id}>
                        {headerGroup.headers.map((header) => (
                          <TableHead scope="col" key={header.id} className="px-4">
                            <table.FlexRender header={header} />
                          </TableHead>
                        ))}
                      </TableRow>
                    ))}
                  </TableHeader>
                  <TableBody>
                    {table.getRowModel().rows.map((row) => (
                      <TableRow
                        key={row.id}
                        className="cursor-pointer focus-within:bg-muted/50"
                        onClick={(event) => {
                          if (
                            (event.target as HTMLElement).closest(
                              'button,a,input',
                            )
                          )
                            return
                          openEmployee(row.original)
                        }}
                      >
                        {row.getAllCells().map((cell) => (
                          <TableCell key={cell.id} className="px-4 py-3">
                            <table.FlexRender cell={cell} />
                          </TableCell>
                        ))}
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            ) : (
              <Empty className="rounded-xl border border-dashed py-12">
                <EmptyHeader>
                  <EmptyTitle>
                    {search.onlyFlagged
                      ? 'გადასამოწმებელი ჩანაწერები არ არის'
                      : search.q
                        ? 'შესაბამისი თანამშრომელი არ მოიძებნა'
                        : 'ამ თვეში გამოთვლები ჯერ არ არის'}
                  </EmptyTitle>
                  {search.q || search.onlyFlagged ? (
                    <EmptyContent>შეცვალეთ ფილტრის პირობები.</EmptyContent>
                  ) : null}
                </EmptyHeader>
              </Empty>
            )}
            <DataPagination
              page={search.page}
              total={view.total}
              pageSize={view.pageSize}
              renderLink={(page) => (
                <Link
                  to="/manage/payroll/review"
                  search={{ ...search, page }}
                  resetScroll={false}
                />
              )}
            />
          </div>
        )}
      </div>
      {selected ? (
        <AttendancePayrollReviewSheet
          key={selected.key}
          actorId={actor.id}
          month={selected.month}
          userId={selected.userId}
          employeeName={selected.employeeName}
          open={sheetOpen}
          onClose={() => setSheetOpen(false)}
          finalFocus={triggerRef}
        />
      ) : null}
    </div>
  )
}
