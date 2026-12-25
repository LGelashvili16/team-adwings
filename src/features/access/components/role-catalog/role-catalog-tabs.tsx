import { Link } from '@tanstack/react-router'
import { IconColumns3, IconUserShield } from '@tabler/icons-react'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '#/components/ui/tabs'
import type { ReactNode } from 'react'
import type { RoleCatalogSearch } from '../../admin-access.schemas'

const views = [
  { value: 'role', label: 'როლები', icon: IconUserShield },
  { value: 'compare', label: 'შედარება', icon: IconColumns3 },
] as const

/** Each view keeps its own choices in the URL, so switching back restores them. */
export function RoleCatalogTabs({
  search,
  children,
}: {
  search: RoleCatalogSearch
  children: ReactNode
}) {
  const active = search.view ?? 'role'
  return (
    <Tabs value={active} className="min-w-0 gap-section-gap">
      <nav
        aria-label="როლების ხედები"
        className="-m-1 min-w-0 overflow-x-auto p-1"
      >
        <TabsList
          aria-label="როლების ხედები"
          size="page"
          className="w-full sm:w-max"
        >
          {views.map(({ value, label, icon: Icon }) => (
            <TabsTrigger
              key={value}
              value={value}
              nativeButton={false}
              className="flex-auto! sm:flex-none!"
              render={
                <Link
                  to="/admin/roles"
                  search={{
                    ...search,
                    view: value === 'role' ? undefined : value,
                  }}
                  aria-current={value === active ? 'page' : undefined}
                />
              }
            >
              <Icon aria-hidden="true" />
              {label}
            </TabsTrigger>
          ))}
        </TabsList>
      </nav>
      {views.map(({ value }) => (
        <TabsContent key={value} value={value} className="min-w-0">
          {value === active ? children : null}
        </TabsContent>
      ))}
    </Tabs>
  )
}
