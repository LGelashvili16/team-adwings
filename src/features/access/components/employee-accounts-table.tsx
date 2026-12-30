import { Link } from '@tanstack/react-router'
import { IconChevronRight } from '@tabler/icons-react'
import { Avatar, AvatarFallback } from '#/components/ui/avatar'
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
} from '#/components/ui/table'
import { parseRoles, roleLabels } from '#/lib/authorization/permissions'
import { accountInitials, accountStatus } from '../access.presentation'
import type { EmployeeAccountSummary } from '../access.types'

export function EmployeeAccountsTable({
  records,
  actorId,
}: {
  records: Array<EmployeeAccountSummary>
  actorId: string
}) {
  const tapGuard = useRowTapGuard()
  const listState = useListLinkState()
  return (
    <Table>
      <TableHeader className="bg-muted/40">
        <TableRow>
          <TableHead className="h-10 pl-4 text-xs md:h-11 md:pl-5 md:text-sm">
            თანამშრომელი
          </TableHead>
          <TableHead className="h-10 text-xs md:h-11 md:text-sm">
            თანამდებობა
          </TableHead>
          <TableHead className="hidden h-10 text-xs md:table-cell md:h-11 md:text-sm">
            სისტემაში წვდომა
          </TableHead>
          <TableHead className="h-10 text-xs md:h-11 md:text-sm">
            სტატუსი
          </TableHead>
          <TableHead className="h-10 w-10 pr-4 md:h-11 md:w-12 md:pr-5">
            <span className="sr-only">დეტალები</span>
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {records.map((record) => {
          const status = accountStatus(record)
          return (
            <TableRow
              key={record.userId}
              className="relative cursor-pointer transition-colors"
              {...tapGuard.linkRowProps}
            >
              <TableCell className="py-2.5 pl-4 text-xs md:py-3.5 md:pl-5 md:text-sm">
                <div className="flex items-center gap-2.5 md:gap-3">
                  <Avatar aria-hidden="true" className="size-7 md:size-8">
                    <AvatarFallback className="text-xs">
                      {accountInitials(record.name)}
                    </AvatarFallback>
                  </Avatar>
                  <div className="flex min-w-0 flex-col">
                    <span className="flex flex-wrap items-center gap-2 font-medium">
                      <Link
                        to="/manage/employees/$employeeId"
                        params={{ employeeId: record.userId }}
                        state={listState}
                        className="break-words text-foreground! hover:underline focus-visible:outline-none after:absolute after:inset-0 focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset"
                      >
                        {record.name}
                      </Link>
                      {record.userId === actorId ? (
                        <Badge variant="secondary">თქვენ</Badge>
                      ) : null}
                    </span>
                    <span
                      className={
                        record.code
                          ? 'font-mono text-xs text-muted-foreground'
                          : 'text-xs text-muted-foreground'
                      }
                    >
                      {record.code ?? 'მომხმარებლის სახელი ჯერ არ არის არჩეული'}
                    </span>
                  </div>
                </div>
              </TableCell>
              <TableCell className="max-w-64 py-2.5 text-xs whitespace-normal wrap-anywhere text-muted-foreground md:py-3.5 md:text-sm">
                {record.jobTitle || 'არ არის მითითებული'}
              </TableCell>
              <TableCell className="hidden py-2.5 text-xs text-muted-foreground md:table-cell md:py-3.5 md:text-sm">
                {parseRoles(record.roles)
                  .map((role) => roleLabels[role])
                  .join(', ')}
              </TableCell>
              <TableCell className="py-2.5 md:py-3.5">
                <Badge variant={status.variant}>{status.label}</Badge>
              </TableCell>
              <TableCell className="py-2.5 pr-4 md:py-3.5 md:pr-5">
                <IconChevronRight
                  className="mx-auto size-4 text-muted-foreground"
                  aria-hidden="true"
                />
              </TableCell>
            </TableRow>
          )
        })}
      </TableBody>
    </Table>
  )
}
