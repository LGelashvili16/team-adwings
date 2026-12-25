import { useMemo } from 'react'
import { Link } from '@tanstack/react-router'
import {
  createColumnHelper,
  tableFeatures,
  useTable,
} from '@tanstack/react-table'
import { IconCheck, IconMinus } from '@tabler/icons-react'
import { cn } from 'cn'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '#/components/ui/table'
import {
  hasPermission,
  isRoleBoundPermission,
  roleLabels,
} from '#/lib/authorization/permissions'
import { permissionLabels } from '../../admin-access.content'
import { RoleBoundMark } from './role-bound-mark'
import type { Permission, Role } from '#/lib/authorization/permissions'
import type { PermissionGroup } from '../../permission-groups'

type Item = { permission: Permission; groupId: PermissionGroup['id'] }
const features = tableFeatures({})
const helper = createColumnHelper<typeof features, Item>()

/** The first column stays in place while the roles scroll sideways, so it needs a solid surface. */
const stickyColumn =
  'sticky left-0 border-r bg-card whitespace-normal max-md:min-w-44 max-md:max-w-44 max-md:text-xs md:min-w-60'

/** Fixed role definitions form a bounded matrix, so no server list pagination is needed. */
export function RoleComparisonTable({
  roles,
  groups,
}: {
  roles: ReadonlyArray<Role>
  groups: ReadonlyArray<PermissionGroup>
}) {
  const columns = useMemo(
    () =>
      helper.columns([
        helper.accessor('permission', {
          header: 'უფლება',
          cell: ({ row }) => (
            <span className="flex items-center justify-between gap-2">
              <span>{permissionLabels[row.original.permission]}</span>
              {isRoleBoundPermission(row.original.permission) ? (
                <RoleBoundMark />
              ) : null}
            </span>
          ),
        }),
        ...roles.map((role) =>
          helper.display({
            id: role,
            header: () => (
              <Link
                to="/admin/roles"
                search={{ role }}
                className="rounded-sm underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                {roleLabels[role]}
              </Link>
            ),
            cell: ({ row }) => (
              <GrantMark
                granted={hasPermission([role], row.original.permission)}
              />
            ),
          }),
        ),
      ]),
    [roles],
  )
  const data = useMemo(
    () =>
      groups.flatMap((group) =>
        group.permissions.map((permission): Item => ({
          permission,
          groupId: group.id,
        })),
      ),
    [groups],
  )
  const table = useTable({
    features,
    columns,
    data,
    getRowId: (row) => row.permission,
  })
  const rows = table.getRowModel().rows
  return (
    // The table scrolls inside its own box so both the role names and the permission names stay visible.
    <div className="min-w-0 [&>[data-slot=table-container]]:max-h-[70dvh] [&>[data-slot=table-container]]:overscroll-x-contain">
      <Table aria-label="როლების უფლებების შედარება">
        <TableHeader>
          {table.getHeaderGroups().map((group) => (
            <TableRow key={group.id} className="hover:bg-transparent">
              {group.headers.map((header, index) => (
                <TableHead
                  key={header.id}
                  scope="col"
                  className={cn(
                    // A collapsed border does not travel with a sticky cell; an inset shadow does.
                    'sticky top-0 z-20 h-14 bg-card px-3 shadow-[inset_0_-1px_0_var(--border)]',
                    index === 0
                      ? cn(stickyColumn, 'z-30 px-4')
                      : // Role names wrap between words only, so the longest word sets the width.
                        'min-w-20 px-2 text-center text-xs wrap-normal whitespace-normal',
                  )}
                >
                  <table.FlexRender header={header} />
                </TableHead>
              ))}
            </TableRow>
          ))}
        </TableHeader>
        {groups.map((group) => (
          <TableBody
            key={group.id}
            className="not-last:[&_tr:last-child]:border-b"
          >
            <TableRow className="bg-muted hover:bg-muted">
              <TableHead
                scope="rowgroup"
                colSpan={columns.length}
                className="h-9 px-4"
              >
                <span className="sticky left-4 inline-flex items-center gap-2 text-xs">
                  <group.icon
                    className="size-icon-sm text-muted-foreground"
                    aria-hidden="true"
                  />
                  {group.label}
                </span>
              </TableHead>
            </TableRow>
            {rows
              .filter((row) => row.original.groupId === group.id)
              .map((row) => (
                <TableRow key={row.id} className="group/row hover:bg-muted">
                  {row.getAllCells().map((cell, index) =>
                    index === 0 ? (
                      <TableHead
                        key={cell.id}
                        scope="row"
                        className={cn(
                          stickyColumn,
                          'z-10 h-auto px-4 py-2.5 font-normal transition-colors group-hover/row:bg-muted',
                        )}
                      >
                        <table.FlexRender cell={cell} />
                      </TableHead>
                    ) : (
                      <TableCell key={cell.id} className="px-2 py-2.5">
                        <table.FlexRender cell={cell} />
                      </TableCell>
                    ),
                  )}
                </TableRow>
              ))}
          </TableBody>
        ))}
      </Table>
    </div>
  )
}

/** A missing grant is ordinary, not a failure, so it stays quiet instead of red. */
export function GrantMark({ granted }: { granted: boolean }) {
  return (
    <span className="flex justify-center">
      {granted ? (
        <span className="flex size-6 items-center justify-center rounded-full bg-badge-green text-badge-green-foreground">
          <IconCheck className="size-icon-sm" aria-hidden="true" />
          <span className="sr-only">აქვს</span>
        </span>
      ) : (
        <span className="flex size-6 items-center justify-center text-muted-foreground">
          <IconMinus className="size-icon-sm" aria-hidden="true" />
          <span className="sr-only">არ აქვს</span>
        </span>
      )}
    </span>
  )
}
