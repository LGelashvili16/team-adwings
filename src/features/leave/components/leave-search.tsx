import { useEffect, useEffectEvent, useRef } from 'react'
import { useForm, useStore } from '@tanstack/react-form'
import {
  IconAdjustmentsHorizontal,
  IconSearch,
  IconX,
} from '@tabler/icons-react'
import {
  FilterResetButton,
  PILL_FILTER_SELECT_CLASS,
} from '#/components/common/filter-reset-button'
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '#/components/ui/accordion'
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
  InputGroupButton,
  InputGroupInput,
} from '#/components/ui/input-group'
import { useIsMobile } from '#/hooks/use-mobile'
import { cn } from '#/lib/utils'
import { leaveSearchSchema, leaveFilterSchema } from '../leave.schemas'
import type { LeaveSearch as Search } from '../leave.schemas'
import { LeaveSelect } from './leave-select'

const statuses = [
  { value: 'all', label: 'ყველა სტატუსი' },
  { value: 'pending', label: 'მოლოდინში' },
  { value: 'approved', label: 'დამტკიცებული' },
  { value: 'rejected', label: 'უარყოფილი' },
  { value: 'cancelled', label: 'გაუქმებული' },
]
const sorts = [
  { value: 'newest', label: 'ჯერ ახალი' },
  { value: 'oldest', label: 'ჯერ ძველი' },
  { value: 'date-asc', label: 'დაწყების ზრდადობით' },
  { value: 'date-desc', label: 'დაწყების კლებადობით' },
]
const signature = (search: Search) =>
  JSON.stringify([
    search.page ?? 1,
    search.q ?? '',
    search.status ?? 'all',
    search.sort ?? 'newest',
    search.requestId ?? '',
  ])
export function LeaveSearch({
  search,
  onChange,
}: {
  search: Search
  onChange: (next: Search, replace: boolean) => void
}) {
  const isMobile = useIsMobile()
  const applied = signature(search)
  const previous = useRef(applied)
  const pending = useRef(new Set<string>())
  const form = useForm({
    defaultValues: {
      q: search.q ?? '',
      status: search.status ?? 'all',
      sort: search.sort ?? 'newest',
    },
    validators: {
      onChange: leaveFilterSchema,
      onSubmit: leaveFilterSchema,
    },
    onSubmit: ({ value }) => commit(value, false),
  })
  const draft = useStore(form.store, (state) => state.values)
  function commit(value: Search, replace: boolean) {
    const result = leaveSearchSchema.safeParse(value)
    if (!result.success) return
    const next = { ...search, ...result.data, page: 1 }
    const key = signature(next)
    if (key === applied || pending.current.has(key)) return
    pending.current.add(key)
    onChange(next, replace)
  }
  const debounce = useEffectEvent(() => commit(draft, true))
  useEffect(() => {
    if (previous.current === applied) return
    previous.current = applied
    if (pending.current.delete(applied)) return
    pending.current.clear()
    form.reset({
      q: search.q ?? '',
      status: search.status ?? 'all',
      sort: search.sort ?? 'newest',
    })
  }, [applied, form, search.q, search.status, search.sort])
  useEffect(() => {
    if (
      draft.q.trim() === (search.q ?? '') &&
      draft.status === (search.status ?? 'all') &&
      draft.sort === (search.sort ?? 'newest')
    )
      return
    const timer = setTimeout(debounce, 300)
    return () => clearTimeout(timer)
  }, [
    draft.q,
    draft.status,
    draft.sort,
    applied,
    search.q,
    search.status,
    search.sort,
  ])
  const activeCount =
    (search.q?.trim() ? 1 : 0) +
    (search.status && search.status !== 'all' ? 1 : 0) +
    (search.sort && search.sort !== 'newest' ? 1 : 0) +
    (search.requestId ? 1 : 0)

  const fields = (
    <FieldGroup
      className={cn(
        isMobile
          ? 'flex flex-col gap-control-gap'
          : 'flex flex-row flex-wrap items-start gap-control-gap',
      )}
    >
      <form.Field name="q">
        {(field) => (
          <Field
            className={cn(isMobile ? 'w-full' : 'min-w-0 md:w-72')}
            data-invalid={!field.state.meta.isValid}
          >
            <FieldLabel htmlFor="leave-search" className="sr-only">
              მოთხოვნების ძიება
            </FieldLabel>
            <InputGroup className="h-control-md rounded-full px-1">
              <InputGroupAddon>
                <IconSearch
                  className="size-icon-sm md:size-icon-md"
                  aria-hidden="true"
                />
              </InputGroupAddon>
              <InputGroupInput
                id="leave-search"
                className="h-full"
                placeholder="სახელი ან კომენტარი"
                value={field.state.value}
                onChange={(event) => field.handleChange(event.target.value)}
                onBlur={field.handleBlur}
                aria-invalid={!field.state.meta.isValid}
                aria-describedby="leave-search-error"
              />
              {field.state.value ? (
                <InputGroupAddon align="inline-end">
                  <InputGroupButton
                    size="icon-xs"
                    className="rounded-full"
                    aria-label="ძიების გასუფთავება"
                    onClick={() => {
                      field.handleChange('')
                      commit({ ...form.state.values, q: '' }, false)
                    }}
                  >
                    <IconX aria-hidden="true" />
                  </InputGroupButton>
                </InputGroupAddon>
              ) : null}
            </InputGroup>
            <FieldError
              id="leave-search-error"
              errors={field.state.meta.errors}
            />
          </Field>
        )}
      </form.Field>
      <form.Field name="status">
        {(field) => (
          <Field className={cn(isMobile ? 'w-full' : 'w-full md:w-auto')}>
            <FieldLabel htmlFor="leave-status" className="sr-only">
              მოთხოვნის სტატუსი
            </FieldLabel>
            <LeaveSelect
              id="leave-status"
              value={field.state.value}
              items={statuses}
              triggerClassName={PILL_FILTER_SELECT_CLASS}
              onChange={(value) => {
                const parsed = leaveSearchSchema.shape.status.safeParse(value)
                if (parsed.success && parsed.data) {
                  field.handleChange(parsed.data)
                  commit({ ...form.state.values, status: parsed.data }, false)
                }
              }}
            />
          </Field>
        )}
      </form.Field>
      <form.Field name="sort">
        {(field) => (
          <Field className={cn(isMobile ? 'w-full' : 'w-full md:w-auto')}>
            <FieldLabel htmlFor="leave-sort" className="sr-only">
              მოთხოვნების დალაგება
            </FieldLabel>
            <LeaveSelect
              id="leave-sort"
              value={field.state.value}
              items={sorts}
              triggerClassName={PILL_FILTER_SELECT_CLASS}
              onChange={(value) => {
                const parsed = leaveSearchSchema.shape.sort.safeParse(value)
                if (parsed.success && parsed.data) {
                  field.handleChange(parsed.data)
                  commit({ ...form.state.values, sort: parsed.data }, false)
                }
              }}
            />
          </Field>
        )}
      </form.Field>
      {search.requestId ? (
        <Button
          type="button"
          variant="outline"
          depth="raised"
          className={cn(
            'h-control-md rounded-full px-3 text-xs md:text-sm',
            isMobile && 'w-full',
          )}
          onClick={() => {
            pending.current.clear()
            form.reset({
              q: search.q ?? '',
              status: search.status ?? 'all',
              sort: search.sort ?? 'newest',
            })
            onChange({ ...search, requestId: undefined, page: 1 }, false)
          }}
        >
          ყველა მოთხოვნა
        </Button>
      ) : null}
      {search.q ||
      (search.status && search.status !== 'all') ||
      (search.sort && search.sort !== 'newest') ? (
        <FilterResetButton
          onClick={() => {
            pending.current.clear()
            form.reset({
              q: '',
              status: 'all',
              sort: 'newest',
            })
            onChange(
              {
                ...search,
                page: 1,
                q: undefined,
                status: undefined,
                sort: undefined,
              },
              false,
            )
          }}
        />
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
    </form>
  )
}
