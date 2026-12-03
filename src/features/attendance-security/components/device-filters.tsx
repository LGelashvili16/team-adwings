import { useEffect, useRef } from 'react'
import { useForm } from '@tanstack/react-form'
import {
  IconAdjustmentsHorizontal,
  IconSearch,
  IconX,
} from '@tabler/icons-react'
import type { z } from 'zod'
import {
  securityListSchema,
  securityListFormSchema,
} from '../attendance-security.schemas'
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
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#/components/ui/select'
import { useIsMobile } from '#/hooks/use-mobile'
import { cn } from '#/lib/utils'

export function DeviceFilters({
  search,
  onChange,
  showState = true,
}: {
  search: z.infer<typeof securityListSchema>
  onChange: (next: z.infer<typeof securityListSchema>) => void
  showState?: boolean
}) {
  const isMobile = useIsMobile()
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const form = useForm({
    defaultValues: search,
    validators: {
      onSubmit: securityListFormSchema,
      onChange: securityListFormSchema,
    },
    onSubmit: ({ value }) => {
      if (timer.current) clearTimeout(timer.current)
      onChange({ ...securityListSchema.parse(value), page: 1 })
    },
  })
  useEffect(() => {
    if (timer.current) clearTimeout(timer.current)
    form.setFieldValue('q', search.q)
    form.setFieldValue('state', search.state)
    form.setFieldValue('sort', search.sort)
    form.setFieldValue('userId', search.userId)
    return () => {
      if (timer.current) clearTimeout(timer.current)
    }
  }, [search.q, search.page, search.state, search.sort, search.userId, form])
  const stateLabels = {
    all: 'ყველა',
    pending: 'დასადასტურებელი',
    approved: 'აქტიური',
    rejected: 'უარყოფილი',
    revoked: 'გაუქმებული',
  }
  const activeCount =
    (search.q ? 1 : 0) +
    (showState && search.state !== 'all' ? 1 : 0) +
    (search.sort !== 'newest' ? 1 : 0)
  const hasFilters = activeCount > 0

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
            <FieldLabel htmlFor="device-search" className="sr-only">
              ძიება
            </FieldLabel>
            <InputGroup className="h-control-md rounded-full px-1">
              <InputGroupAddon>
                <IconSearch
                  className="size-icon-sm md:size-icon-md"
                  aria-hidden="true"
                />
              </InputGroupAddon>
              <InputGroupInput
                id="device-search"
                className="h-full"
                placeholder="თანამშრომელი ან მოწყობილობა"
                value={field.state.value}
                onChange={(event) => {
                  const q = event.target.value
                  field.handleChange(q)
                  if (timer.current) clearTimeout(timer.current)
                  timer.current = setTimeout(() => {
                    const parsed = securityListSchema.safeParse({
                      ...search,
                      q,
                      page: 1,
                    })
                    if (parsed.success) onChange(parsed.data)
                  }, 300)
                }}
                aria-describedby="device-search-error"
                onBlur={field.handleBlur}
                aria-invalid={!field.state.meta.isValid}
              />
              {field.state.value ? (
                <InputGroupAddon align="inline-end">
                  <InputGroupButton
                    size="icon-xs"
                    className="rounded-full"
                    aria-label="ძიების გასუფთავება"
                    onClick={() => {
                      if (timer.current) clearTimeout(timer.current)
                      field.handleChange('')
                      onChange(
                        securityListSchema.parse({
                          ...search,
                          q: '',
                          page: 1,
                        }),
                      )
                    }}
                  >
                    <IconX aria-hidden="true" />
                  </InputGroupButton>
                </InputGroupAddon>
              ) : null}
            </InputGroup>
            <FieldError
              id="device-search-error"
              errors={field.state.meta.errors}
            />
          </Field>
        )}
      </form.Field>
      {showState ? (
        <Field className={cn(isMobile ? 'w-full' : 'w-full md:w-auto')}>
          <FieldLabel htmlFor="device-state" className="sr-only">
            სტატუსი
          </FieldLabel>
          <Select
            value={search.state}
            onValueChange={(state) => {
              if (timer.current) clearTimeout(timer.current)
              const next = securityListSchema.safeParse({
                ...form.state.values,
                state,
                page: 1,
              })
              if (next.success) onChange(next.data)
            }}
          >
            <SelectTrigger
              id="device-state"
              aria-label="სტატუსი"
              className={PILL_FILTER_SELECT_CLASS}
            >
              <SelectValue>{stateLabels[search.state]}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                {Object.entries(stateLabels).map(([value, label]) => (
                  <SelectItem key={value} value={value}>
                    {label}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
        </Field>
      ) : null}
      <Field className={cn(isMobile ? 'w-full' : 'w-full md:w-auto')}>
        <FieldLabel htmlFor="device-sort" className="sr-only">
          დალაგება
        </FieldLabel>
        <Select
          value={search.sort}
          onValueChange={(sort) => {
            if (timer.current) clearTimeout(timer.current)
            const next = securityListSchema.safeParse({
              ...form.state.values,
              sort,
              page: 1,
            })
            if (next.success) onChange(next.data)
          }}
        >
          <SelectTrigger
            id="device-sort"
            aria-label="დალაგება"
            className={PILL_FILTER_SELECT_CLASS}
          >
            <SelectValue>
              {search.sort === 'newest' ? 'ჯერ ახალი' : 'ჯერ ძველი'}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              <SelectItem value="newest">ჯერ ახალი</SelectItem>
              <SelectItem value="oldest">ჯერ ძველი</SelectItem>
            </SelectGroup>
          </SelectContent>
        </Select>
      </Field>
      {hasFilters ? (
        <FilterResetButton
          onClick={() => {
            if (timer.current) clearTimeout(timer.current)
            onChange(
              securityListSchema.parse({
                ...search,
                q: '',
                state: showState ? 'all' : search.state,
                sort: 'newest',
                page: 1,
              }),
            )
          }}
        />
      ) : null}
    </FieldGroup>
  )

  return (
    <form
      className="w-full"
      noValidate
      aria-label="მოწყობილობების ფილტრები"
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
