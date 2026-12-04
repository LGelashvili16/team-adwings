import { z } from 'zod'
import { useForm, useStore } from '@tanstack/react-form'
import {
  IconAdjustmentsHorizontal,
  IconCalendarMonth,
  IconCircleHalf2,
  IconSearch,
} from '@tabler/icons-react'
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '#/components/ui/accordion'
import { Badge } from '#/components/ui/badge'
import { PILL_FILTER_SELECT_CLASS } from '#/components/common/filter-reset-button'
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from '#/components/ui/field'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from '#/components/ui/input-group'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#/components/ui/select'
import { Tabs, TabsList, TabsTrigger } from '#/components/ui/tabs'
import { Spinner } from '#/components/ui/spinner'
import { useIsMobile } from '#/hooks/use-mobile'
import { useUrlFilterForm } from '#/hooks/use-url-filter-form'
import { formatGeorgianMonth } from '#/lib/date-format'
import { monthlyPeriodSchema, monthlySearchSchema } from '../monthly.schemas'
import { PayrollMonthControl } from './payroll-month-control'
import type { ReactNode } from 'react'
import type { MonthlySearch } from '../monthly.schemas'

const schema = z.object({
  q: monthlySearchSchema.shape.q.removeDefault(),
  sort: monthlySearchSchema.shape.sort.removeDefault(),
  period: monthlyPeriodSchema.optional(),
})
const periods = {
  all: 'მთელი თვე',
  first: 'პირველი ნაწილი',
  salary: 'მეორე ნაწილი',
} as const
const compactPeriods = { all: 'თვე', first: '1/2', salary: '2/2' } as const
const signature = (search: MonthlySearch) =>
  JSON.stringify([
    search.q,
    search.sort,
    search.period,
    search.page,
    search.month,
    search.view,
  ])

export function MonthlyFilters({
  search,
  onChange,
  payrollMonth,
  payrollPeriod,
  isPeriodLoading,
  onMonthChange,
  children,
  periodPanelId,
}: {
  search: MonthlySearch
  onChange: (search: MonthlySearch) => void
  payrollMonth?: string
  payrollPeriod?: MonthlySearch['period']
  isPeriodLoading: boolean
  onMonthChange: (month: string) => void
  children: ReactNode
  periodPanelId?: string
}) {
  const isMobile = useIsMobile()
  const { q, sort, period } = search
  const urlValues: z.input<typeof schema> = { q, sort, period }
  const form = useForm({
    defaultValues: urlValues,
    validators: { onChange: schema, onSubmit: schema },
    onSubmit: ({ value }) => {
      const next = {
        ...search,
        ...value,
        period: periodPanelId ? value.period : undefined,
        page: 1,
      }
      if (claimNavigation(signature(next))) onChange(next)
    },
  })
  const draft = useStore(form.store, (state) => state.values)
  const { claimNavigation } = useUrlFilterForm({
    form,
    appliedKey: signature(search),
    urlValues,
    draft,
    isDraftApplied:
      draft.q.trim() === q &&
      draft.sort === sort &&
      (!periodPanelId || draft.period === period),
    onDebouncedCommit: () => void form.handleSubmit(),
  })
  const activeCount =
    (q.trim() ? 1 : 0) +
    (sort !== 'name' ? 1 : 0) +
    (periodPanelId && (payrollPeriod ?? period ?? 'all') !== 'all' ? 1 : 0)

  const periodTabs = periodPanelId ? (
    <form.Field name="period">
      {(field) => {
        const selectPeriod = (value: unknown) => {
          const selected = monthlyPeriodSchema.safeParse(value)
          if (selected.success && selected.data !== field.state.value) {
            field.handleChange(selected.data)
            void form.handleSubmit()
          }
        }
        return (
          <Tabs
            className="w-full shrink-0 md:w-auto"
            value={payrollPeriod ?? field.state.value ?? 'all'}
            onValueChange={selectPeriod}
          >
            <TabsList
              aria-label="სახელფასო პერიოდი"
              activateOnFocus={false}
              className="w-full gap-0.5 group-data-horizontal/tabs:h-control-md md:w-max"
            >
              {monthlyPeriodSchema.options.map((value) => (
                <TabsTrigger
                  key={value}
                  id={`${periodPanelId}-${value}`}
                  value={value}
                  type="button"
                  aria-label={
                    value === 'all'
                      ? periods[value]
                      : `${compactPeriods[value]} ${periods[value]}`
                  }
                  aria-controls={periodPanelId}
                  onClick={
                    isPeriodLoading && value === payrollPeriod
                      ? () => selectPeriod(value)
                      : undefined
                  }
                  className="px-2 text-xs tabular-nums"
                >
                  {isPeriodLoading && value === search.period ? (
                    <Spinner className="size-3.5" aria-hidden="true" />
                  ) : value === 'all' ? (
                    <IconCalendarMonth
                      className="size-3.5"
                      aria-hidden="true"
                    />
                  ) : (
                    <IconCircleHalf2
                      className={
                        value === 'first' ? 'size-3.5 -scale-x-100' : 'size-3.5'
                      }
                      aria-hidden="true"
                    />
                  )}
                  {compactPeriods[value]}
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
        )
      }}
    </form.Field>
  ) : null

  const fields = (
    <>
      <form.Field name="q">
        {(field) => (
          <Field
            className="min-w-0 md:w-64 md:min-w-44"
            data-invalid={!field.state.meta.isValid}
          >
            <FieldLabel htmlFor="monthly-search" className="sr-only">
              თანამშრომლის ძიება
            </FieldLabel>
            <InputGroup className="h-control-md rounded-full px-1">
              <InputGroupAddon>
                <IconSearch
                  className="size-icon-sm md:size-icon-md"
                  aria-hidden="true"
                />
              </InputGroupAddon>
              <InputGroupInput
                className="h-full"
                id="monthly-search"
                placeholder="თანამშრომლის ძიება"
                maxLength={100}
                value={field.state.value}
                onBlur={field.handleBlur}
                onChange={(e) => field.handleChange(e.target.value)}
                aria-invalid={!field.state.meta.isValid}
                aria-describedby={
                  !field.state.meta.isValid ? 'monthly-search-error' : undefined
                }
              />
            </InputGroup>
            <FieldError
              id="monthly-search-error"
              errors={field.state.meta.errors}
            />
          </Field>
        )}
      </form.Field>
      {payrollMonth ? (
        <PayrollMonthControl month={payrollMonth} onChange={onMonthChange} />
      ) : null}
      <form.Field name="sort">
        {(field) => (
          <Field className="md:w-max md:shrink-0">
            <FieldLabel htmlFor="monthly-sort" className="sr-only">
              დალაგება
            </FieldLabel>
            <Select
              value={field.state.value}
              onValueChange={(v) => {
                if (v === 'name' || v === 'name_desc') {
                  field.handleChange(v)
                  void form.handleSubmit()
                }
              }}
            >
              <SelectTrigger
                id="monthly-sort"
                className={PILL_FILTER_SELECT_CLASS}
              >
                <SelectValue>
                  {field.state.value === 'name'
                    ? 'სახელით: ა-ჰ'
                    : 'სახელით: ჰ-ა'}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  <SelectItem value="name">სახელით: ა-ჰ</SelectItem>
                  <SelectItem value="name_desc">სახელით: ჰ-ა</SelectItem>
                </SelectGroup>
              </SelectContent>
            </Select>
          </Field>
        )}
      </form.Field>
      {periodTabs}
    </>
  )

  return (
    <form
      aria-label="სახელფასო ფილტრები"
      className="flex min-w-0 flex-col gap-control-gap md:-m-1 md:flex-row md:items-start md:overflow-x-auto md:p-1"
      noValidate
      onSubmit={(e) => {
        e.preventDefault()
        void form.handleSubmit()
      }}
    >
      {isMobile ? (
        <div className="w-full rounded-xl border bg-card px-3 shadow-card">
          <Accordion>
            <AccordionItem value="filters">
              <AccordionTrigger className="items-center gap-3 py-2.5 text-sm hover:no-underline">
                <span className="flex shrink-0 items-center gap-control-gap font-medium">
                  <IconAdjustmentsHorizontal
                    className="size-icon-md text-muted-foreground"
                    aria-hidden="true"
                  />
                  ფილტრები
                  {activeCount > 0 ? (
                    <Badge variant="secondary" className="tabular-nums">
                      {activeCount}
                    </Badge>
                  ) : null}
                </span>
                {payrollMonth ? (
                  <span className="ml-auto text-right text-xs text-muted-foreground">
                    {formatGeorgianMonth(payrollMonth)}
                  </span>
                ) : null}
              </AccordionTrigger>
              <AccordionContent className="pt-1 pb-3">
                <FieldGroup className="gap-control-gap">{fields}</FieldGroup>
              </AccordionContent>
            </AccordionItem>
          </Accordion>
        </div>
      ) : (
        fields
      )}
      {children}
    </form>
  )
}
