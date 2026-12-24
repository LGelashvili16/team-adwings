import { Link } from '@tanstack/react-router'
import { cn } from 'cn'
import { roleLabels, roleSchema } from '#/lib/authorization/permissions'
import { describeRole, roleIcons } from '../../role-catalog'
import type { Role } from '#/lib/authorization/permissions'
import type { RoleCatalogSearch } from '../../admin-access.schemas'

/**
 * Role chooser: a sticky list beside the details from the tablet breakpoint, and a swipeable row
 * above them on phones.
 */
export function RoleList({
  search,
  active,
}: {
  search: RoleCatalogSearch
  active: Role
}) {
  return (
    <nav
      aria-label="როლები"
      className="min-w-0 md:sticky md:top-4 md:rounded-xl md:border md:bg-card md:p-2 md:shadow-card"
    >
      <ul className="-mx-1 flex snap-x gap-1 overflow-x-auto px-1 pb-1 md:mx-0 md:flex-col md:overflow-visible md:px-0 md:pb-0">
        {roleSchema.options.map((role) => {
          const Icon = roleIcons[role]
          const current = role === active
          const { granted } = describeRole(role)
          return (
            <li key={role} className="shrink-0 snap-start">
              <Link
                to="/admin/roles"
                search={{ ...search, role }}
                aria-current={current ? 'page' : undefined}
                // Bring the opened role into the phone row; `nearest` never moves a visible one.
                ref={
                  current
                    ? (node) =>
                        node?.scrollIntoView({
                          block: 'nearest',
                          inline: 'nearest',
                        })
                    : undefined
                }
                className={cn(
                  'flex items-center gap-2.5 rounded-lg border border-transparent px-3 py-2 text-sm whitespace-nowrap text-muted-foreground transition-colors duration-(--duration-normal) outline-none hover:bg-accent hover:text-accent-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 motion-reduce:transition-none max-md:border-border max-md:bg-background md:whitespace-normal',
                  current &&
                    'bg-accent font-medium text-accent-foreground max-md:border-primary/30 max-md:bg-accent',
                )}
              >
                <Icon className="size-icon-md shrink-0" aria-hidden="true" />
                <span className="min-w-0 md:flex-1">{roleLabels[role]}</span>
                <span className="text-xs font-normal tabular-nums">
                  {granted}
                  <span className="sr-only"> უფლება</span>
                </span>
              </Link>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
