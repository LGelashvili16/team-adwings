import { useMemo } from 'react'
import { Link } from '@tanstack/react-router'
import { IconArrowsSort } from '@tabler/icons-react'
import {
  createColumnHelper,
  tableFeatures,
  useTable,
} from '@tanstack/react-table'
import { cn } from 'cn'
import { Avatar, AvatarFallback } from '#/components/ui/avatar'
import { Badge } from '#/components/ui/badge'
import { Button } from '#/components/ui/button'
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
import { roleIcons } from '../role-catalog'
import { AdminAccountMenu } from './admin-account-menu'
import type { AdminAccountAction } from './admin-account-dialog'
import type { Actor } from '#/lib/authorization/actor'
import type { AdminAccount } from '../admin-access.types'
import type { AdminAccountSearch } from '../admin-access.schemas'

const features = tableFeatures({})
const helper = createColumnHelper<typeof features, AdminAccount>()
/** Phones show the status and roles under the name, so the table fits without sideways scrolling. */
const columnClasses: Record<string, string> = {
  name: 'pl-4 md:pl-5 whitespace-normal',
  roles: 'hidden md:table-cell whitespace-normal',
  state: 'hidden md:table-cell',
  actions: 'w-12 pr-4 text-right md:pr-5',
}

export function AdminAccountsTable({
  items,
  actor,
  search,
  onAction,
}: {
  items: Array<AdminAccount>
  actor: Actor
  search: AdminAccountSearch
  onAction: (
    account: AdminAccount,
    action: AdminAccountAction | 'authorization',
    trigger: HTMLElement | null,
  ) => void
}) {
  const columns = useMemo(
    () =>
      helper.columns([
        helper.accessor('name', {
          header: () => (
            <Button
              variant="link"
              size="sm"
              className="px-0"
              nativeButton={false}
              role="link"
              render={
                <Link
                  to="/admin/access"
                  search={{
                    ...search,
                    page: 1,
                    sort:
                      (search.sort ?? 'name-asc') === 'name-asc'
                        ? 'name-desc'
                        : 'name-asc',
                  }}
                />
              }
            >
              მომხმარებელი
              <IconArrowsSort data-icon="inline-end" aria-hidden="true" />
            </Button>
          ),
          cell: ({ row }) => (
            <div className="flex items-start gap-3 md:items-center">
              <Avatar aria-hidden="true">
                <AvatarFallback className="text-xs">
                  {accountInitials(row.original.name)}
                </AvatarFallback>
              </Avatar>
              <div className="flex min-w-0 flex-col gap-0.5">
                <span className="flex flex-wrap items-center gap-2 font-medium wrap-anywhere">
                  {row.original.name}
                  {row.original.userId === actor.id ? (
                    <Badge variant="secondary">თქვენ</Badge>
                  ) : null}
                </span>
                <span
                  className={cn(
                    'text-xs text-muted-foreground',
                    row.original.username && 'font-mono',
                  )}
                >
                  {row.original.username ??
                    'მომხმარებლის სახელი ჯერ არ არის არჩეული'}
                </span>
                <div className="flex flex-wrap gap-1.5 pt-1 md:hidden">
                  <AccountStatusBadge account={row.original} />
                  <AccountRoles account={row.original} />
                </div>
              </div>
            </div>
          ),
        }),
        helper.accessor('roles', {
          header: 'როლები',
          cell: ({ row }) => <AccountRoles account={row.original} />,
        }),
        helper.accessor('state', {
          header: 'სტატუსი',
          cell: ({ row }) => <AccountStatusBadge account={row.original} />,
        }),
        helper.display({
          id: 'actions',
          header: () => <span className="sr-only">მოქმედებები</span>,
          cell: ({ row }) => (
            <AdminAccountMenu
              account={row.original}
              actor={actor}
              onAction={(action, trigger) =>
                onAction(row.original, action, trigger)
              }
            />
          ),
        }),
      ]),
    [actor, search, onAction],
  )
  const table = useTable({
    features,
    columns,
    data: items,
    getRowId: (row) => row.userId,
  })
  return (
    <Table>
      <TableHeader className="bg-muted/40">
        {table.getHeaderGroups().map((group) => (
          <TableRow key={group.id}>
            {group.headers.map((header) => (
              <TableHead
                key={header.id}
                className={cn('h-11', columnClasses[header.column.id])}
                aria-sort={
                  header.column.id === 'name' &&
                  (!search.sort || search.sort.startsWith('name-'))
                    ? search.sort === 'name-desc'
                      ? 'descending'
                      : 'ascending'
                    : undefined
                }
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
                className={cn(
                  'py-3 max-md:align-top',
                  columnClasses[cell.column.id],
                )}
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

function AccountStatusBadge({ account }: { account: AdminAccount }) {
  const status = accountStatus(account)
  return <Badge variant={status.variant}>{status.label}</Badge>
}

function AccountRoles({ account }: { account: AdminAccount }) {
  const roles = parseRoles(account.roles)
  const { allow, deny } = account.permissionOverrides
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {roles.length ? (
        roles.map((role) => {
          const Icon = roleIcons[role]
          return (
            <Badge key={role} variant="secondary">
              <Icon data-icon="inline-start" aria-hidden="true" />
              {roleLabels[role]}
            </Badge>
          )
        })
      ) : (
        <span className="text-xs text-muted-foreground">
          როლი არ არის განსაზღვრული
        </span>
      )}
      {allow.length || deny.length ? (
        <Badge variant="blue" className="tabular-nums">
          {[
            allow.length ? `${allow.length} ცალკე ჩართული` : null,
            deny.length ? `${deny.length} ცალკე გამორთული` : null,
          ]
            .filter(Boolean)
            .join(', ')}
        </Badge>
      ) : null}
    </div>
  )
}
