import type { ReactNode } from 'react'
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
import { Badge } from '#/components/ui/badge'
import { Button } from '#/components/ui/button'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from '#/components/ui/input-group'
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from '#/components/ui/field'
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
  timesheetFiltersSchema,
  timesheetSearchSchema,
} from '../timesheets.schemas'
import type { TimesheetSearch as Search } from '../timesheets.types'

const statuses = [
  { value: 'all', label: 'ყველა სტატუსი' },
  { value: 'open', label: 'მიმდინარე' },
  { value: 'pending', label: 'განხილვის მოლოდინში' },
  { value: 'rejected', label: 'უარყოფილი' },
  { value: 'approved', label: 'დადასტურებული' },
] as const
const signature = (search: Search) =>
  JSON.stringify([
    search.page ?? 0,
    search.q ?? '',
    search.status ?? 'all',
    search.sort ?? 'date-desc',
    search.month,
    search.userId,
  ])

export function CompanyTimesheetFilters({
  search,
  onChange,
  period,
  hideSearch = false,
}: {
  search: Search
  onChange: (search: Search, replace: boolean) => void
  period?: ReactNode
  hideSearch?: boolean
}) {
  const isMobile = useIsMobile()
  const urlValues = { q: search.q ?? '', status: search.status ?? 'all' }
  const form = useForm({
    defaultValues: urlValues,
    validators: {
      onChange: timesheetFiltersSchema,
      onSubmit: timesheetFiltersSchema,
    },
    onSubmit: ({ value }) => commit(value.q, value.status, false),
  })
  const draft = useStore(form.store, (state) => state.values)
  const { claimNavigation, resetDraft } = useUrlFilterForm({
    form,
    appliedKey: signature(search),
    urlValues,
    draft,
    isDraftApplied:
      draft.q.trim() === urlValues.q && draft.status === urlValues.status,
    onDebouncedCommit: (value) => commit(value.q, value.status, true),
  })
  function commit(q: string, status: string, replace: boolean) {
    const parsed = timesheetFiltersSchema.safeParse({ q, status })
    if (!parsed.success) return
    const next = {
      ...search,
      ...parsed.data,
      q: parsed.data.q || undefined,
      status: parsed.data.status === 'all' ? undefined : parsed.data.status,
      page: 0,
    }
    if (claimNavigation(signature(next))) onChange(next, replace)
  }
  const activeCount =
    (!hideSearch && search.q?.trim() ? 1 : 0) +
    (search.status && search.status !== 'all' ? 1 : 0)

  const fields = (
    <FieldGroup
      className={cn(
        isMobile
          ? 'flex flex-col gap-control-gap'
          : 'flex flex-row flex-wrap items-start gap-control-gap',
      )}
    >
      {!hideSearch ? (
        <form.Field name="q">
          {(field) => (
            <Field
              className={cn(isMobile ? 'w-full' : 'min-w-0 flex-1 sm:max-w-md')}
              data-invalid={!field.state.meta.isValid}
            >
              <FieldLabel htmlFor="timesheet-user-search" className="sr-only">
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
                  id="timesheet-user-search"
                  name="q"
                  className="h-full"
                  placeholder="მომხმარებლის სახელი"
                  value={field.state.value}
                  onBlur={field.handleBlur}
                  onChange={(event) => field.handleChange(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key !== 'Enter' || event.nativeEvent.isComposing)
                      return
                    event.preventDefault()
                    void form.handleSubmit()
                  }}
                  aria-invalid={!field.state.meta.isValid}
                  aria-describedby="timesheet-user-search-error"
                />
              </InputGroup>
              <FieldError
                id="timesheet-user-search-error"
                errors={field.state.meta.errors}
              />
            </Field>
          )}
        </form.Field>
      ) : null}
      <form.Field name="status">
        {(field) => (
          <Field
            className={cn(isMobile ? 'w-full' : 'w-auto')}
            data-invalid={!field.state.meta.isValid}
          >
            <FieldLabel htmlFor="timesheet-status" className="sr-only">
              დღის სტატუსი
            </FieldLabel>
            <Select
              value={field.state.value}
              items={statuses}
              onValueChange={(value) => {
                const parsed =
                  timesheetSearchSchema.shape.status.safeParse(value)
                if (!parsed.success || !parsed.data) return
                field.handleChange(parsed.data)
                commit(form.getFieldValue('q'), parsed.data, false)
              }}
            >
              <SelectTrigger
                id="timesheet-status"
                className="w-full rounded-full px-3 text-xs md:text-sm dark:shadow-control-raised dark:active:shadow-control-pressed data-[size=default]:h-control-md"
                aria-label="დღის სტატუსი"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent className="w-max min-w-(--anchor-width) max-w-[calc(100vw-2rem)]">
                <SelectGroup>
                  {statuses.map((status) => (
                    <SelectItem key={status.value} value={status.value}>
                      {status.label}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
            <FieldError errors={field.state.meta.errors} />
          </Field>
        )}
      </form.Field>
      {period ? (
        <div className={cn(isMobile ? 'w-full' : 'w-auto')}>{period}</div>
      ) : null}
      {search.q || (search.status && search.status !== 'all') ? (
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
            resetDraft({ q: '', status: 'all' })
            onChange(
              { ...search, q: undefined, status: undefined, page: 0 },
              false,
            )
          }}
        >
          <IconX className="size-icon-sm md:size-icon-md" aria-hidden="true" />
          <span className={cn(!isMobile && 'md:sr-only')}>გასუფთავება</span>
        </Button>
      ) : null}
    </FieldGroup>
  )

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault()
        void form.handleSubmit()
      }}
      className="min-w-0 flex-1"
    >
      {isMobile ? (
        <div className="rounded-xl border bg-muted/25 px-3">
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
