import { IconCheck, IconLock } from '@tabler/icons-react'
import { cn } from 'cn'
import { Badge } from '#/components/ui/badge'
import {
  Empty,
  EmptyContent,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '#/components/ui/empty'
import { Skeleton } from '#/components/ui/skeleton'
import { permissionSchema, roleLabels } from '#/lib/authorization/permissions'
import { permissionLabels } from '../../admin-access.content'
import {
  describeRole,
  roleAssigners,
  roleDescriptions,
  roleIcons,
} from '../../role-catalog'
import type { ReactNode } from 'react'
import type { Role } from '#/lib/authorization/permissions'

/**
 * One role: who it is for, who holds it, and what it opens. `accounts` is undefined while the
 * count loads and null when it is unavailable.
 */
export function RoleDetails({
  role,
  accounts,
}: {
  role: Role
  accounts: number | null | undefined
}) {
  const Icon = roleIcons[role]
  const { granted, reached, unreached } = describeRole(role)
  return (
    <article
      aria-labelledby="role-title"
      className="flex min-w-0 flex-col gap-group-gap"
    >
      <header className="flex flex-col gap-group-gap rounded-xl border bg-card p-4 shadow-card md:p-5">
        <div className="flex items-start gap-3">
          <span
            aria-hidden="true"
            className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-accent text-accent-foreground"
          >
            <Icon className="size-icon-lg" />
          </span>
          <div className="flex min-w-0 flex-col gap-1">
            <h2 id="role-title" className="text-section-title">
              {roleLabels[role]}
            </h2>
            <p className="text-sm text-pretty text-muted-foreground">
              {roleDescriptions[role]}
            </p>
          </div>
        </div>
        <dl className="grid grid-cols-2 gap-3 border-t pt-4 sm:grid-cols-3">
          <RoleFact label="უფლებები">
            {granted} / {permissionSchema.options.length}
          </RoleFact>
          <RoleFact label="აქტიური ანგარიშები">
            {accounts === undefined ? (
              <span role="status" aria-busy="true">
                <span className="sr-only">ანგარიშები იტვირთება</span>
                <Skeleton
                  aria-hidden="true"
                  className="h-5 w-8 motion-reduce:animate-none"
                />
              </span>
            ) : (
              (accounts ?? 'უცნობია')
            )}
          </RoleFact>
          <RoleFact label="როლს ანიჭებს" className="max-sm:col-span-2">
            {roleAssigners(role)}
          </RoleFact>
        </dl>
      </header>
      {reached.length ? (
        // Columns rather than grid rows: areas differ a lot in length and would leave holes.
        <div className="gap-group-gap xl:columns-2">
          {reached.map((group) => (
            <section
              key={group.id}
              aria-labelledby={`role-group-${group.id}`}
              className="mb-group-gap min-w-0 break-inside-avoid rounded-xl border bg-card shadow-card last:mb-0"
            >
              <div className="flex items-center gap-2.5 border-b px-4 py-3">
                <group.icon
                  className="size-icon-md shrink-0 text-muted-foreground"
                  aria-hidden="true"
                />
                <h3
                  id={`role-group-${group.id}`}
                  className="min-w-0 flex-1 text-card-title"
                >
                  {group.label}
                </h3>
                <Badge variant="secondary" className="tabular-nums">
                  {group.granted.length} / {group.permissions.length}
                </Badge>
              </div>
              <ul className="flex flex-col gap-2.5 px-4 py-3.5">
                {group.granted.map((permission) => (
                  <li key={permission} className="flex items-start gap-2.5">
                    <IconCheck
                      className="mt-0.5 size-icon-md shrink-0 text-badge-green-foreground"
                      aria-hidden="true"
                    />
                    <span className="min-w-0">
                      {permissionLabels[permission]}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      ) : (
        <Empty className="rounded-xl border bg-card shadow-card">
          <EmptyHeader>
            <EmptyMedia>
              <IconLock aria-hidden="true" />
            </EmptyMedia>
            <EmptyTitle>დამატებითი უფლებები არ აქვს</EmptyTitle>
          </EmptyHeader>
          <EmptyContent className="text-muted-foreground">
            საკუთარი დასწრება, ხელფასი, შვებულება და განრიგი ყველა ანგარიშისთვის
            ხელმისაწვდომია.
          </EmptyContent>
        </Empty>
      )}
      {reached.length && unreached.length ? (
        <p className="px-1 text-sm text-pretty text-muted-foreground">
          <span className="font-medium text-foreground">წვდომა არ აქვს:</span>{' '}
          {unreached.map((group) => group.label).join(' · ')}
        </p>
      ) : null}
    </article>
  )
}

function RoleFact({
  label,
  className,
  children,
}: {
  label: string
  className?: string
  children: ReactNode
}) {
  return (
    <div className={cn('flex min-w-0 flex-col gap-1', className)}>
      <dt className="text-caption">{label}</dt>
      <dd className="text-sm font-medium tabular-nums">{children}</dd>
    </div>
  )
}
