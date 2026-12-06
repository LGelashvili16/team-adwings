import { Link, useLocation } from '@tanstack/react-router'
import { IconCalendarCheck, IconClock } from '@tabler/icons-react'
import type { ReactNode } from 'react'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '#/components/ui/tabs'

const attendanceLinks = [
  { to: '/attendance', label: 'დასწრება', icon: IconCalendarCheck },
  { to: '/timesheets', label: 'სამუშაო საათები', icon: IconClock },
] as const

export function AttendanceNavigation({ children }: { children: ReactNode }) {
  const pathname = useLocation({ select: (location) => location.pathname })
  const activePath = pathname.replace(/\/$/, '')
  return (
    <Tabs value={activePath} className="min-w-0 gap-section-gap">
      <nav
        aria-label="დასწრების განყოფილებები"
        className="-m-1 overflow-x-auto p-1"
      >
        <TabsList
          aria-label="დასწრების განყოფილებები"
          size="page"
          className="w-full sm:w-auto"
        >
          {attendanceLinks.map((item) => (
            <TabsTrigger
              nativeButton={false}
              key={item.to}
              value={item.to}
              className="flex-auto! sm:flex-none!"
              render={
                <Link
                  to={item.to}
                  aria-current={activePath === item.to ? 'page' : undefined}
                />
              }
            >
              <item.icon aria-hidden="true" />
              {item.label}
            </TabsTrigger>
          ))}
        </TabsList>
      </nav>
      {attendanceLinks.map((item) => (
        <TabsContent key={item.to} value={item.to}>
          {activePath === item.to ? children : null}
        </TabsContent>
      ))}
    </Tabs>
  )
}
