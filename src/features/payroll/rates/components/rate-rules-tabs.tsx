import {
  IconAlertTriangle,
  IconClockHour4,
  IconLuggage,
  IconMapPin,
  IconWallet,
} from '@tabler/icons-react'
import { Card } from '#/components/ui/card'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '#/components/ui/tabs'
import {
  changedRuleCount,
  rateSectionOfField,
  rateSections,
} from '../payroll-rates.presentation'
import {
  ClockRulesPanel,
  FixedSalaryRulesPanel,
  GpsRulesPanel,
  ReviewLimitsPanel,
} from './rate-rule-panels'
import { BusinessTripRulesPanel } from './business-trip-rules'
import type { PayrollRatesForm } from '../hooks/use-payroll-rates-form'
import type { RateSection } from '../payroll-rates.presentation'
import type { RateRules } from '../payroll-rates.rules'
import type { Icon } from '@tabler/icons-react'
import type { ComponentType } from 'react'

type RulePanelProps = { form: PayrollRatesForm; baseline: RateRules }

const sectionTabs: Record<
  RateSection,
  {
    label: string
    /** Fits a half-width tab on narrow cards. */
    shortLabel: string
    icon: Icon
    Panel: ComponentType<RulePanelProps>
  }
> = {
  clock: {
    label: 'საათობრივი',
    shortLabel: 'საათობრივი',
    icon: IconClockHour4,
    Panel: ClockRulesPanel,
  },
  gps: {
    label: 'GPS სამუშაოები',
    shortLabel: 'GPS',
    icon: IconMapPin,
    Panel: GpsRulesPanel,
  },
  fixed: {
    label: 'ფიქსირებული ხელფასი',
    shortLabel: 'ფიქსირებული',
    icon: IconWallet,
    Panel: FixedSalaryRulesPanel,
  },
  trip: {
    label: 'მივლინება',
    shortLabel: 'მივლინება',
    icon: IconLuggage,
    Panel: BusinessTripRulesPanel,
  },
  review: {
    label: 'გადამოწმების ზღვრები',
    shortLabel: 'ზღვრები',
    icon: IconAlertTriangle,
    Panel: ReviewLimitsPanel,
  },
}

export function isRateSection(value: unknown): value is RateSection {
  return rateSections.some((section) => section === value)
}

/** Unsaved edit count of one group, shown inside its tab so hidden edits are never forgotten. */
function TabChangeCount({
  form,
  baseline,
  section,
}: RulePanelProps & { section: RateSection }) {
  return (
    <form.Subscribe
      selector={(state) =>
        changedRuleCount(section, baseline, state.values.rules)
      }
    >
      {(count) =>
        count > 0 ? (
          <span className="inline-flex h-4.5 min-w-4.5 items-center justify-center rounded-full bg-badge-blue px-1 text-xs font-medium tabular-nums text-badge-blue-foreground animate-in fade-in-0 zoom-in-95 duration-(--duration-normal) motion-reduce:animate-none">
            {count}
            <span className="sr-only"> ცვლილება</span>
          </span>
        ) : null
      }
    </form.Subscribe>
  )
}

/**
 * The rule groups as one card with an internal tab strip, ordered by who they affect. Every
 * panel stays mounted while hidden, so unsaved values and validation errors survive switching
 * and the save preview always covers all groups.
 */
export function RateRulesTabs({
  form,
  baseline,
  section,
  onSectionChange,
}: RulePanelProps & {
  section: RateSection
  onSectionChange: (section: RateSection) => void
}) {
  return (
    <Card className="@container min-w-0 gap-0 rounded-2xl py-0 shadow-card">
      <Tabs
        value={section}
        onValueChange={(value) => {
          if (isRateSection(value)) onSectionChange(value)
        }}
        className="gap-0"
      >
        <div className="flex max-w-full border-b bg-muted/20 px-4 py-3">
          <form.Subscribe
            selector={(state) =>
              // A joined string keeps the selector result stable between renders.
              rateSections
                .filter((candidate) =>
                  Object.entries(state.fieldMeta).some(
                    ([name, meta]) =>
                      rateSectionOfField(name) === candidate &&
                      meta.errors.length > 0,
                  ),
                )
                .join(',')
            }
          >
            {(invalidSections) => (
              // Narrow cards show the four groups as a 2x2 grid so none is hidden off-screen.
              <TabsList
                aria-label="წესების ჯგუფები"
                className="grid w-full shrink-0 grid-cols-2 gap-0.5 group-data-horizontal/tabs:h-auto @xl:flex @xl:w-fit @xl:group-data-horizontal/tabs:h-9"
              >
                {rateSections.map((value) => {
                  const {
                    label,
                    shortLabel,
                    icon: TabIcon,
                  } = sectionTabs[value]
                  const invalid = invalidSections.split(',').includes(value)
                  return (
                    <TabsTrigger
                      key={value}
                      value={value}
                      className="h-8 px-3 @xl:h-[calc(100%-1px)]"
                    >
                      <TabIcon aria-hidden="true" />
                      <span className="@4xl:hidden">{shortLabel}</span>
                      <span className="hidden @4xl:inline">{label}</span>
                      <TabChangeCount
                        form={form}
                        baseline={baseline}
                        section={value}
                      />
                      {invalid ? (
                        <span className="size-1.5 rounded-full bg-destructive">
                          <span className="sr-only">შეცდომა</span>
                        </span>
                      ) : null}
                    </TabsTrigger>
                  )
                })}
              </TabsList>
            )}
          </form.Subscribe>
        </div>
        {rateSections.map((value) => {
          const { Panel } = sectionTabs[value]
          return (
            <TabsContent
              key={value}
              value={value}
              keepMounted
              data-rate-section={value}
              className="min-w-0 pb-1 data-[hidden]:hidden"
            >
              <Panel form={form} baseline={baseline} />
            </TabsContent>
          )
        })}
      </Tabs>
    </Card>
  )
}
