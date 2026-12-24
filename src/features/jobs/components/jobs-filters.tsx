import { useForm, useStore } from '@tanstack/react-form'
import {
  IconAdjustmentsHorizontal,
  IconSearch,
  IconX,
} from '@tabler/icons-react'
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '#/components/ui/accordion'
import { MultiChoiceFilter } from '#/components/common/multi-choice-filter'
import { Badge } from '#/components/ui/badge'
import { Button } from '#/components/ui/button'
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
import { cn } from '#/lib/utils'
import {
  activeJobStatuses,
  jobFilterSchema,
  jobKindSchema,
  jobStatusSchema,
} from '../jobs.schemas'
import { jobKinds, jobStatuses } from '../jobs.presentation'
import { jobsMonthRange } from '../jobs.dates'
import { isActiveJobStatusFilter } from '../jobs.rules'
import { JobsDateRange } from './jobs-date-range'
import type { JobKind, JobSearch, JobStatus } from '../jobs.types'
import type { z } from 'zod'

type Filters = z.infer<typeof jobFilterSchema>
const signature = (search: JobSearch) =>
  JSON.stringify([
    search.q,
    search.status,
    search.kind,
    search.scope,
    search.deadlineState,
    search.sort,
    search.page,
    search.from,
    search.to,
  ])
const statusOptions = jobStatusSchema.options.map((value) => ({
  value,
  label: jobStatuses[value].label,
}))
const kindOptions = jobKindSchema.options.map((value) => ({
  value,
  label: jobKinds[value].label,
}))
/** `2 ...` up to one less than every option; a full selection has its own text. */
const countSummaries = (total: number, noun: string) =>
  Array.from({ length: total - 2 }, (_, index) => `${index + 2} ${noun}`)
const statusSummaries = [
  'ყველა სტატუსი',
  'აქტიური სამუშაოები',
  ...statusOptions.map((option) => option.label),
  ...countSummaries(statusOptions.length, 'სტატუსი'),
]
const kindSummaries = [
  'ყველა ტიპი',
  ...kindOptions.map((option) => option.label),
  ...countSummaries(kindOptions.length, 'ტიპი'),
]
function statusSummary(statuses: ReadonlyArray<JobStatus>) {
  if (statuses.length === statusOptions.length) return 'ყველა სტატუსი'
  if (isActiveJobStatusFilter(statuses)) return 'აქტიური სამუშაოები'
  if (statuses.length === 1) return jobStatuses[statuses[0]].label
  return `${statuses.length} სტატუსი`
}
function kindSummary(kinds: ReadonlyArray<JobKind>) {
  if (kinds.length === kindOptions.length) return 'ყველა ტიპი'
  if (kinds.length === 1) return jobKinds[kinds[0]].label
  return `${kinds.length} ტიპი`
}
const filterFields = [
  {
    name: 'scope',
    label: 'სამუშაოები',
    options: [
      { value: 'all', label: 'ყველა სამუშაო' },
      { value: 'mine', label: 'ჩემზე მინიჭებული' },
      { value: 'related', label: 'ჩემთან დაკავშირებული' },
    ],
  },
  {
    name: 'sort',
    label: 'დალაგება და ვადა',
    options: [
      { value: 'newest', label: 'ჯერ ახალი' },
      { value: 'oldest', label: 'ჯერ ძველი' },
      { value: 'title', label: 'სათაურით' },
      { value: 'deadline_asc', label: 'ჯერ ახლო ვადა' },
      { value: 'deadline_desc', label: 'ჯერ შორი ვადა' },
      { value: 'upcoming', label: 'დღეს და მომავალი ვადები' },
      { value: 'overdue', label: 'ვადაგადაცილებული' },
    ],
  },
] as const

function countActiveFilters(search: JobSearch) {
  const defaultRange = jobsMonthRange()
  let count = 0
  if (
    search.deadlineState === 'all' &&
    (search.from !== defaultRange.from || search.to !== defaultRange.to)
  )
    count++
  if (search.q.trim()) count++
  if (!isActiveJobStatusFilter(search.status)) count++
  if (search.kind.length !== kindOptions.length) count++
  if (search.scope !== 'all') count++
  if (search.deadlineState !== 'all' || search.sort !== 'newest') count++
  return count
}

export function JobsFilters({
  search,
  onChange,
  showSearch = true,
}: {
  search: JobSearch
  onChange: (search: JobSearch, replace?: boolean) => void
  showSearch?: boolean
}) {
  const isMobile = useIsMobile()
  const urlValues: Filters = {
    from: search.from,
    to: search.to,
    q: search.q,
    status: search.status,
    kind: search.kind,
    scope: search.scope,
    deadlineState: search.deadlineState,
    sort: search.sort,
  }
  const form = useForm({
    defaultValues: urlValues,
    validators: { onChange: jobFilterSchema, onSubmit: jobFilterSchema },
    onSubmit: ({ value }) => commit(value, false),
  })
  const draft = useStore(form.store, (state) => state.values)
  // Only the free-text query is debounced; selects and dates commit directly.
  const { claimNavigation, resetDraft } = useUrlFilterForm({
    form,
    appliedKey: signature(search),
    urlValues,
    draft,
    isDraftApplied: draft.q.trim() === search.q,
    onDebouncedCommit: (value) => commit(value, true),
  })
  function commit(value: Filters, replace: boolean) {
    const parsed = jobFilterSchema.safeParse(value)
    if (!parsed.success) return
    const next = { ...search, ...parsed.data, page: 1, pin: undefined }
    if (claimNavigation(signature(next))) onChange(next, replace)
  }

  const activeCount = countActiveFilters(search)

  const fields = (
    <FieldGroup
      className={cn(
        isMobile
          ? 'flex flex-col gap-control-gap'
          : 'flex flex-row flex-wrap items-start gap-control-gap',
      )}
    >
      {showSearch ? (
        <form.Field name="q">
          {(field) => (
            <Field
              className={cn(isMobile ? 'w-full' : 'w-full md:w-80')}
              data-invalid={!field.state.meta.isValid}
            >
              <FieldLabel className="sr-only" htmlFor="jobs-search">
                სამუშაოს ძიება
              </FieldLabel>
              <InputGroup className="h-control-md rounded-full px-1">
                <InputGroupAddon>
                  <IconSearch
                    className="size-icon-sm md:size-icon-md"
                    aria-hidden="true"
                  />
                </InputGroupAddon>
                <InputGroupInput
                  id="jobs-search"
                  className="h-full"
                  placeholder="სამუშაოს ძიება"
                  value={field.state.value}
                  onChange={(event) => field.handleChange(event.target.value)}
                  onBlur={field.handleBlur}
                  aria-invalid={!field.state.meta.isValid}
                  aria-describedby={
                    field.state.meta.errors.length
                      ? 'jobs-search-error'
                      : undefined
                  }
                />
              </InputGroup>
              <FieldError
                id="jobs-search-error"
                errors={field.state.meta.errors}
              />
            </Field>
          )}
        </form.Field>
      ) : null}
      {draft.deadlineState === 'all' ? (
        <Field className={cn(isMobile ? 'w-full' : 'w-full md:w-auto')}>
          <JobsDateRange
            key={`${search.from}:${search.to}`}
            value={{ from: search.from, to: search.to }}
            onChange={(range) => {
              form.setFieldValue('from', range.from)
              form.setFieldValue('to', range.to)
              commit({ ...form.state.values, ...range }, false)
            }}
          />
        </Field>
      ) : null}
      <form.Field name="status">
        {(field) => (
          <Field className={cn(isMobile ? 'w-full' : 'w-auto')}>
            <FieldLabel className="sr-only" htmlFor="jobs-filter-status">
              სამუშაოს სტატუსი
            </FieldLabel>
            <MultiChoiceFilter
              id="jobs-filter-status"
              allLabel="ყველა სტატუსი"
              summary={statusSummary(field.state.value)}
              summaries={statusSummaries}
              options={statusOptions}
              value={field.state.value}
              onChange={(status) => {
                field.handleChange(status)
                commit({ ...form.state.values, status }, false)
              }}
            />
            <FieldError errors={field.state.meta.errors} />
          </Field>
        )}
      </form.Field>
      <form.Field name="kind">
        {(field) => (
          <Field className={cn(isMobile ? 'w-full' : 'w-auto')}>
            <FieldLabel className="sr-only" htmlFor="jobs-filter-kind">
              სამუშაოს ტიპი
            </FieldLabel>
            <MultiChoiceFilter
              id="jobs-filter-kind"
              allLabel="ყველა ტიპი"
              summary={kindSummary(field.state.value)}
              summaries={kindSummaries}
              options={kindOptions}
              value={field.state.value}
              onChange={(kind) => {
                field.handleChange(kind)
                commit({ ...form.state.values, kind }, false)
              }}
            />
            <FieldError errors={field.state.meta.errors} />
          </Field>
        )}
      </form.Field>
      {filterFields.map(({ name, label, options }) => (
        <form.Field key={name} name={name}>
          {(field) => (
            <Field className={cn(isMobile ? 'w-full' : 'w-auto')}>
              <FieldLabel className="sr-only" htmlFor={`jobs-filter-${name}`}>
                {label}
              </FieldLabel>
              <Select
                value={
                  name === 'sort' && draft.deadlineState !== 'all'
                    ? draft.deadlineState
                    : field.state.value
                }
                items={options}
                onValueChange={(value) => {
                  const deadlineState =
                    name === 'sort' &&
                    (value === 'upcoming' || value === 'overdue')
                      ? value
                      : 'all'
                  const parsed = jobFilterSchema.shape[name].safeParse(
                    deadlineState === 'all' ? value : 'deadline_asc',
                  )
                  if (!parsed.success) return
                  field.handleChange(parsed.data)
                  if (name === 'sort')
                    form.setFieldValue('deadlineState', deadlineState)
                  commit({ ...form.state.values, [name]: parsed.data }, false)
                }}
              >
                <SelectTrigger
                  id={`jobs-filter-${name}`}
                  className="w-full rounded-full px-3 text-xs md:text-sm dark:shadow-control-raised dark:active:shadow-control-pressed data-[size=default]:h-control-md"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="w-max min-w-(--anchor-width) max-w-[calc(100vw-2rem)]">
                  <SelectGroup>
                    {options.map((option) => (
                      <SelectItem key={option.value} value={option.value}>
                        {option.label}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
              <FieldError errors={field.state.meta.errors} />
            </Field>
          )}
        </form.Field>
      ))}
      <Button
        type="button"
        variant="destructive"
        depth="raised"
        className={cn(
          'h-control-md rounded-full px-3 text-xs md:size-control-md md:p-0 md:text-sm',
          isMobile && 'w-full',
        )}
        aria-label="ფილტრების გასუფთავება"
        title="ფილტრების გასუფთავება"
        onClick={() => {
          const defaults: Filters = {
            ...jobsMonthRange(),
            q: '',
            status: [...activeJobStatuses],
            kind: [...jobKindSchema.options],
            scope: 'all',
            deadlineState: 'all',
            sort: 'newest',
          }
          resetDraft(defaults)
          onChange({ ...search, ...defaults, page: 1, pin: undefined })
        }}
      >
        <IconX className="size-icon-sm md:size-icon-md" aria-hidden="true" />
        <span className={cn(!isMobile && 'md:sr-only')}>გასუფთავება</span>
      </Button>
    </FieldGroup>
  )

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault()
        void form.handleSubmit()
      }}
    >
      {isMobile ? (
        <div className="rounded-xl border bg-card px-3 shadow-card">
          <Accordion>
            <AccordionItem value="filters">
              <AccordionTrigger className="items-center py-2.5 text-sm hover:no-underline">
                <span className="flex items-center gap-control-gap font-medium">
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
              </AccordionTrigger>
              <AccordionContent className="pt-1 pb-3">
                {fields}
              </AccordionContent>
            </AccordionItem>
          </Accordion>
        </div>
      ) : (
        fields
      )}
      <form.Subscribe selector={(state) => state.errors}>
        {(errors) =>
          errors.length ? (
            <p role="alert" className="mt-2 text-sm text-destructive">
              გადაამოწმეთ ფილტრები.
            </p>
          ) : null
        }
      </form.Subscribe>
    </form>
  )
}
