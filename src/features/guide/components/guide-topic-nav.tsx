import { Link } from '@tanstack/react-router'
import {
  IconBellRinging,
  IconCalendarCog,
  IconCalendarOff,
  IconLuggage,
  IconCalendarStats,
  IconChecklist,
  IconClock,
  IconGps,
  IconLock,
  IconMapPin,
  IconMessageReport,
  IconMoon,
  IconServer,
  IconShieldLock,
  IconSpeakerphone,
  IconUser,
  IconUsers,
  IconWallet,
} from '@tabler/icons-react'
import { cn } from 'cn'
import type { GuideTopicId } from '../guide.schemas'
import type { GuideTopic } from '../guide.types'

export const guideTopicIcons: Record<GuideTopicId, typeof IconClock> = {
  clock: IconClock,
  'auto-checkout': IconMoon,
  'clock-block': IconLock,
  review: IconChecklist,
  schedule: IconCalendarCog,
  timesheets: IconCalendarStats,
  leave: IconCalendarOff,
  'business-trips': IconLuggage,
  payroll: IconWallet,
  employees: IconUser,
  devices: IconShieldLock,
  gps: IconGps,
  jobs: IconMapPin,
  teams: IconUsers,
  announcements: IconSpeakerphone,
  complaints: IconMessageReport,
  notifications: IconBellRinging,
  servers: IconServer,
}

/**
 * The topic panel. A sticky vertical list beside the article from the tablet breakpoint, and a
 * swipeable row above it on phones, so the chosen topic always stays one tap away.
 */
export function GuideTopicNav({
  topics,
  active,
}: {
  topics: ReadonlyArray<Pick<GuideTopic, 'id' | 'title'>>
  active: GuideTopicId
}) {
  return (
    <nav
      aria-label="სახელმძღვანელოს თემები"
      className="min-w-0 md:sticky md:top-4 md:rounded-xl md:border md:bg-card md:p-2 md:shadow-card"
    >
      <ul className="-mx-1 flex snap-x gap-1 overflow-x-auto px-1 pb-1 md:mx-0 md:flex-col md:overflow-visible md:px-0 md:pb-0">
        {topics.map((topic) => {
          const Icon = guideTopicIcons[topic.id]
          const current = topic.id === active
          return (
            <li key={topic.id} className="shrink-0 snap-start">
              <Link
                to="/manage/guide"
                search={{ topic: topic.id }}
                aria-current={current ? 'page' : undefined}
                // On phones the topics form a horizontal row: bring the opened topic into view.
                // `nearest` leaves the page alone when the chip is already visible.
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
                  'flex items-center gap-2.5 rounded-lg border border-transparent px-3 py-2 text-sm whitespace-nowrap text-muted-foreground md:whitespace-normal transition-colors duration-(--duration-normal) outline-none hover:bg-accent hover:text-accent-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 motion-reduce:transition-none max-md:border-border max-md:bg-background',
                  current &&
                    'bg-accent font-medium text-accent-foreground max-md:border-primary/30 max-md:bg-accent',
                )}
              >
                <Icon className="size-4 shrink-0" aria-hidden="true" />
                {topic.title}
              </Link>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
