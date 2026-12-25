import { IconLock } from '@tabler/icons-react'
import { roleSchema } from '#/lib/authorization/permissions'
import { comparePermissions } from '../../role-catalog'
import { roleBoundLabel } from './role-bound-mark'
import { RoleComparisonFilters } from './role-comparison-filters'
import { RoleComparisonTable } from './role-comparison-table'
import type { RoleCatalogSearch } from '../../admin-access.schemas'

export function RoleComparison({
  search,
  onChange,
}: {
  search: RoleCatalogSearch
  onChange: (search: RoleCatalogSearch, replace: boolean) => void
}) {
  const roles = search.roles ?? roleSchema.options
  const groups = comparePermissions({
    roles,
    q: search.q,
    different: search.different,
  })
  return (
    <div className="flex min-w-0 flex-col gap-group-gap">
      <RoleComparisonFilters search={search} onChange={onChange} />
      <div className="min-w-0 overflow-hidden rounded-xl border bg-card shadow-card">
        {groups.length ? (
          <>
            <RoleComparisonTable roles={roles} groups={groups} />
            <p className="flex items-center gap-2 border-t px-4 py-3 text-caption">
              <IconLock className="size-icon-sm shrink-0" aria-hidden="true" />
              {roleBoundLabel}
            </p>
          </>
        ) : (
          <p
            role="status"
            className="px-6 py-12 text-center text-sm text-muted-foreground"
          >
            {search.q
              ? 'შესაბამისი უფლება ვერ მოიძებნა.'
              : 'არჩეულ როლებს ერთნაირი უფლებები აქვს.'}
          </p>
        )}
      </div>
    </div>
  )
}
