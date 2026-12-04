import type { Ref } from 'react'
import {
  IconAdjustmentsHorizontal,
  IconHistory,
  IconWallet,
} from '@tabler/icons-react'
import { TabsList, TabsTrigger } from '#/components/ui/tabs'

export const entryTabs = [
  { value: 'salary', label: 'ხელფასი', icon: IconWallet },
  {
    value: 'adjustments',
    label: 'ბონუსები და ჯარიმები',
    icon: IconAdjustmentsHorizontal,
  },
  { value: 'history', label: 'ისტორია', icon: IconHistory },
] as const
export type EntryTab = (typeof entryTabs)[number]['value']

export function isEntryTab(value: unknown): value is EntryTab {
  return entryTabs.some((tab) => tab.value === value)
}

export function EntryTabList({
  salaryTabRef,
}: {
  /** Payment dialogs return focus to the salary tab. */
  salaryTabRef: Ref<HTMLButtonElement>
}) {
  return (
    <div className="shrink-0 overflow-x-auto border-b border-border/60 px-4 py-3 sm:px-6">
      <TabsList
        aria-label="თვის ჩანაწერის განყოფილებები"
        className="w-full min-w-max gap-0.5 rounded-xl group-data-horizontal/tabs:h-control-md"
        activateOnFocus
      >
        {entryTabs.map(({ value, label, icon: Icon }) => (
          <TabsTrigger
            key={value}
            value={value}
            ref={value === 'salary' ? salaryTabRef : undefined}
            className="min-w-max px-2 text-xs sm:px-3 sm:text-sm"
          >
            <Icon className="hidden size-icon-sm sm:block" aria-hidden="true" />
            {label}
          </TabsTrigger>
        ))}
      </TabsList>
    </div>
  )
}
