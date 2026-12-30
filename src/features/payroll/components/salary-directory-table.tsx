import { Link } from '@tanstack/react-router'
import {
  createColumnHelper,
  tableFeatures,
  useTable,
} from '@tanstack/react-table'
import { IconChevronRight } from '@tabler/icons-react'
import { Badge } from '#/components/ui/badge'
import { useListLinkState } from '#/hooks/use-list-return'
import { useRowTapGuard } from '#/hooks/use-row-tap-guard'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  TableCaption,
} from '#/components/ui/table'
import { formatGeorgianDate } from '#/lib/date-format'
import {
  salaryBasisLabels,
  salaryKindLabels,
  formatSalary,
} from '../salary.presentation'
import type { SalaryEmployee } from '../salary.types'

const features = tableFeatures({})
const helper = createColumnHelper<typeof features, SalaryEmployee>()
function SalaryEmployeeLink({ employee }: { employee: SalaryEmployee }) {
  const listState = useListLinkState()
  return (
    <Link
      className="font-medium text-foreground! hover:underline focus-visible:outline-none after:absolute after:inset-0 focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset"
      to="/manage/payroll/$userId"
      params={{ userId: employee.userId }}
      state={listState}
    >
      {employee.name}
    </Link>
  )
}

const columns = helper.columns([
  helper.accessor('name', {
    header: 'თანამშრომელი',
    cell: ({ row }) => (
      <div className="flex min-w-48 flex-col gap-1 whitespace-normal">
        <SalaryEmployeeLink employee={row.original} />
        <span className="text-xs text-muted-foreground">
          {row.original.username
            ? `@${row.original.username}`
            : 'მომხმარებლის სახელი არ არის მითითებული'}
        </span>
        {row.original.jobTitle ? (
          <span className="text-xs text-muted-foreground">
            {row.original.jobTitle}
          </span>
        ) : null}
        {row.original.status === 'inactive' ? (
          <Badge variant="secondary">არააქტიური</Badge>
        ) : null}
      </div>
    ),
  }),
  helper.display({
    id: 'salary',
    header: 'მოქმედი ხელფასი',
    cell: ({ row }) =>
      row.original.current ? (
        <div className="flex flex-col gap-1">
          <span className="font-medium tabular-nums">
            {formatSalary(row.original.current)}{' '}
            {row.original.current.kind === 'hourly' ? '/ საათში' : '/ თვეში'}
          </span>
          {row.original.current.amountBasis === 'gross' ? (
            <span className="text-xs text-muted-foreground">
              {salaryBasisLabels.gross}
            </span>
          ) : null}
          <Badge variant="secondary">
            {row.original.current.kind === 'monthly'
              ? 'ყოველთვიური'
              : salaryKindLabels.hourly}
          </Badge>
        </div>
      ) : (
        <Badge variant="yellow">განსასაზღვრი</Badge>
      ),
  }),
  helper.display({
    id: 'next',
    header: 'შემდეგი ცვლილება',
    cell: ({ row }) =>
      row.original.next ? (
        <div className="flex flex-col gap-1">
          <span className="tabular-nums">
            {formatSalary(row.original.next)}{' '}
            {row.original.next.kind === 'hourly' ? '/ საათში' : '/ თვეში'}
          </span>
          <span className="text-xs text-muted-foreground">
            {formatGeorgianDate(row.original.next.effectiveFrom)}
          </span>
        </div>
      ) : (
        <span className="text-muted-foreground">არ არის დაგეგმილი</span>
      ),
  }),
  helper.display({
    id: 'details',
    header: () => <span className="sr-only">დეტალები</span>,
    cell: () => (
      <IconChevronRight className="ml-auto size-4" aria-hidden="true" />
    ),
  }),
])

export function SalaryDirectoryTable({
  records,
}: {
  records: SalaryEmployee[]
}) {
  const tapGuard = useRowTapGuard()
  const table = useTable({
    features,
    columns,
    data: records,
    getRowId: (row) => row.userId,
  })
  return (
    <Table>
      <TableCaption className="sr-only">
        თანამშრომლების მოქმედი და დაგეგმილი ხელფასები
      </TableCaption>
      <TableHeader className="bg-muted/40">
        {table.getHeaderGroups().map((group) => (
          <TableRow key={group.id}>
            {group.headers.map((header) => (
              <TableHead
                key={header.id}
                scope="col"
                className="h-10 px-3 text-xs whitespace-nowrap md:h-11 md:px-4 md:text-sm"
              >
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
            className="relative cursor-pointer transition-colors"
            {...tapGuard.linkRowProps}
          >
            {row.getAllCells().map((cell) => (
              <TableCell
                key={cell.id}
                className="px-3 py-2.5 text-xs md:px-4 md:py-3.5 md:text-sm"
              >
                <table.FlexRender cell={cell} />
              </TableCell>
            ))}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}
