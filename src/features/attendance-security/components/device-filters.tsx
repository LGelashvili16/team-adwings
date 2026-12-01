import { useEffect, useRef } from 'react'
import { useForm } from '@tanstack/react-form'
import { IconSearch, IconX } from '@tabler/icons-react'
import type { z } from 'zod'
import {
  securityListSchema,
  securityListFormSchema,
} from '../attendance-security.schemas'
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

const pillSelectTriggerClass =
  'w-full rounded-full px-3 dark:shadow-control-raised dark:active:shadow-control-pressed data-[size=default]:h-11 md:w-auto md:data-[size=default]:h-9'

export function DeviceFilters({
  search,
  onChange,
  showState = true,
}: {
  search: z.infer<typeof securityListSchema>
  onChange: (next: z.infer<typeof securityListSchema>) => void
  showState?: boolean
}) {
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
  const hasFilters = Boolean(
    search.q ||
    (showState && search.state !== 'all') ||
    search.sort !== 'newest',
  )
  return (
    <form
      noValidate
      aria-label="მოწყობილობების ფილტრები"
      onSubmit={(event) => {
        event.preventDefault()
        void form.handleSubmit()
      }}
    >
      <FieldGroup className="flex flex-wrap items-start gap-2 md:flex-row">
        <form.Field name="q">
          {(field) => (
            <Field
              className="min-w-0 md:w-72"
              data-invalid={!field.state.meta.isValid}
            >
              <FieldLabel htmlFor="device-search" className="sr-only">
                ძიება
              </FieldLabel>
              <InputGroup className="h-11 rounded-full px-1 md:h-9">
                <InputGroupAddon>
                  <IconSearch aria-hidden="true" />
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
              </InputGroup>
              <FieldError
                id="device-search-error"
                errors={field.state.meta.errors}
              />
            </Field>
          )}
        </form.Field>
        {showState ? (
          <Field className="md:w-auto">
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
                className={pillSelectTriggerClass}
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
        <Field className="md:w-auto">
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
              className={pillSelectTriggerClass}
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
          <Button
            type="button"
            variant="outline"
            depth="raised"
            className="h-11 rounded-full px-3 md:h-9"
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
          >
            <IconX data-icon="inline-start" aria-hidden="true" />
            გასუფთავება
          </Button>
        ) : null}
      </FieldGroup>
    </form>
  )
}
