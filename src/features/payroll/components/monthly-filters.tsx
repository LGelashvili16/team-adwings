import { z } from 'zod'
import { useForm, useStore } from '@tanstack/react-form'
import { IconAdjustmentsHorizontal, IconSearch } from '@tabler/icons-react'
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
import { useIsMobile } from '#/hooks/use-mobile'
import { useUrlFilterForm } from '#/hooks/use-url-filter-form'
import { formatGeorgianMonth } from '#/lib/date-format'
import { adjustmentsSearchSchema } from '../monthly.schemas'
import { PayrollMonthControl } from './payroll-month-control'
import type { ReactNode } from 'react'
import type { AdjustmentsSearch } from '../monthly.schemas'

const schema = z.object({
  q: adjustmentsSearchSchema.shape.q.removeDefault(),
  sort: adjustmentsSearchSchema.shape.sort.removeDefault(),
})
const signature = (search: AdjustmentsSearch) =>
  JSON.stringify([search.q, search.sort, search.page, search.month])

/** Search, month and sort for the adjustments tab; the text search is debounced into the URL. */
export function MonthlyFilters({
  search,
  onChange,
  payrollMonth,
  onMonthChange,
  children,
}: {
  search: AdjustmentsSearch
  onChange: (search: AdjustmentsSearch) => void
  payrollMonth?: string
  onMonthChange: (month: string) => void
  children: ReactNode
}) {
  const isMobile = useIsMobile()
  const { q, sort } = search
  const urlValues: z.input<typeof schema> = { q, sort }
  const form = useForm({
    defaultValues: urlValues,
    validators: { onChange: schema, onSubmit: schema },
    onSubmit: ({ value }) => {
      const next = {
        ...search,
        ...value,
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
    isDraftApplied: draft.q.trim() === q && draft.sort === sort,
    onDebouncedCommit: () => void form.handleSubmit(),
  })
  const activeCount = (q.trim() ? 1 : 0) + (sort !== 'name' ? 1 : 0)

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
