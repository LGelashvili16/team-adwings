import { useState } from 'react'
import { getRouteApi, Link } from '@tanstack/react-router'
import {
  QueryClient,
  QueryClientProvider,
  useQuery,
} from '@tanstack/react-query'
import { LoadErrorAlert } from '#/components/common/load-error-alert'
import { roleAccountCountsQueryOptions } from '../admin-access.queries'
import { defaultCatalogRole } from '../role-catalog'
import { RoleCatalogTabs } from '../components/role-catalog/role-catalog-tabs'
import { RoleComparison } from '../components/role-catalog/role-comparison'
import { RoleDetails } from '../components/role-catalog/role-details'
import { RoleList } from '../components/role-catalog/role-list'

const route = getRouteApi('/_authenticated/admin/roles')

export function RolesPage() {
  const { actor } = route.useRouteContext()
  return <RolesCache key={actor.id} />
}

function RolesCache() {
  const [client] = useState(() => new QueryClient())
  return (
    <QueryClientProvider client={client}>
      <RolesWorkspace />
    </QueryClientProvider>
  )
}

function RolesWorkspace() {
  const search = route.useSearch()
  const navigate = route.useNavigate()
  return (
    <section className="flex min-w-0 flex-col gap-section-gap">
      <h1 className="text-page-title">როლები და უფლებები</h1>
      <RoleCatalogTabs search={search}>
        {search.view === 'compare' ? (
          <RoleComparison
            search={search}
            onChange={(next, replace) =>
              void navigate({ search: next, replace, resetScroll: false })
            }
          />
        ) : (
          <RoleOverview />
        )}
      </RoleCatalogTabs>
      <p className="px-1 text-sm text-pretty text-muted-foreground">
        ერთი ანგარიშისთვის უფლების ცალკე დაშვება ან აკრძალვა იმართება გვერდზე{' '}
        <Link
          to="/admin/access"
          className="font-medium text-primary underline-offset-4 hover:underline"
        >
          მომხმარებლების წვდომა
        </Link>
        .
      </p>
    </section>
  )
}

function RoleOverview() {
  const { actor } = route.useRouteContext()
  const search = route.useSearch()
  const role = search.role ?? defaultCatalogRole
  const query = useQuery(roleAccountCountsQueryOptions(actor.id))
  const counts = query.data?.ok ? query.data.value : null
  const failed = query.isError || query.data?.ok === false
  return (
    <div className="grid items-start gap-section-gap md:grid-cols-[15rem_minmax(0,1fr)] lg:grid-cols-[17rem_minmax(0,1fr)]">
      <RoleList search={search} active={role} />
      <div className="flex min-w-0 flex-col gap-group-gap">
        {failed ? (
          <LoadErrorAlert
            onRetry={() => query.refetch()}
            retrying={query.isFetching}
          >
            ანგარიშების რაოდენობა ვერ ჩაიტვირთა. როლების უფლებები სწორად ჩანს.
          </LoadErrorAlert>
        ) : null}
        <RoleDetails
          role={role}
          accounts={
            counts
              ? (counts.find((item) => item.role === role)?.accounts ?? 0)
              : failed
                ? null
                : undefined
          }
        />
      </div>
    </div>
  )
}
