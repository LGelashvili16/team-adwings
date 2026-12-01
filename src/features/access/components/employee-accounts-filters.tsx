import { useEffect, useEffectEvent, useId, useRef } from 'react'
import { useForm, useStore } from '@tanstack/react-form'
import { IconSearch, IconX } from '@tabler/icons-react'
import { z } from 'zod'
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
import { EmploymentDirectoryFilter } from '#/features/employees/components/employment-directory-filter'
import { accountListSchema, employeeAccountSortSchema } from '../access.schemas'
import type {
  EmployeeAccountSearch,
  EmployeeAccountSort,
} from '../access.schemas'

const sortOptions = [
  { value: 'name-asc', label: 'სახელით: ა-ჰ' },
  { value: 'name-desc', label: 'სახელით: ჰ-ა' },
  { value: 'newest', label: 'ბოლოს დამატებული' },
] as const satisfies ReadonlyArray<{
  value: EmployeeAccountSort
  label: string
}>

const queryFormSchema = z.object({
  q: accountListSchema.shape.q.unwrap(),
})

const pillSelectTriggerClass =
  'w-full rounded-full px-3 dark:shadow-control-raised dark:active:shadow-control-pressed data-[size=default]:h-11 md:w-auto md:data-[size=default]:h-9'

const signature = (search: EmployeeAccountSearch) =>
  JSON.stringify([
    search.page,
    search.q ?? '',
    search.employment ?? 'current',
    search.sort ?? 'name-asc',
  ])

export function EmployeeAccountsFilters({
  search,
  onChange,
}: {
  search: EmployeeAccountSearch
  onChange: (next: EmployeeAccountSearch, replace: boolean) => void
}) {
  const id = useId()
  const pending = useRef(new Set<string>())
  const applied = signature(search)
  const previous = useRef(applied)
  const form = useForm({
    defaultValues: { q: search.q ?? '' },
    validators: {
      onChange: queryFormSchema,
      onSubmit: queryFormSchema,
    },
    onSubmit: ({ value }) => commit({ q: value.q }, false),
  })
  const draftQuery = useStore(form.store, (state) => state.values.q)

  function commit(
    patch: {
      q?: string
      employment?: 'current' | 'former'
      sort?: EmployeeAccountSort
    },
    replace: boolean,
  ) {
    const rawQ = patch.q ?? form.getFieldValue('q')
    const parsedQuery = queryFormSchema.safeParse({ q: rawQ })
    if (!parsedQuery.success) return
    const nextEmployment = patch.employment ?? search.employment ?? 'current'
    const nextSort = patch.sort ?? search.sort ?? 'name-asc'
    const next: EmployeeAccountSearch = {
      ...search,
      q: parsedQuery.data.q || undefined,
      employment: nextEmployment === 'current' ? undefined : nextEmployment,
      sort: nextSort === 'name-asc' ? undefined : nextSort,
      page: 1,
    }
    const nextKey = signature(next)
    if (nextKey === applied || pending.current.has(nextKey)) return
    pending.current.add(nextKey)
    onChange(next, replace)
  }

  const applyDebounced = useEffectEvent(() => commit({ q: draftQuery }, true))

  useEffect(() => {
    if (previous.current === applied) return
    previous.current = applied
    if (pending.current.delete(applied)) return
    pending.current.clear()
    form.reset({ q: search.q ?? '' })
  }, [applied, form, search.q])

  useEffect(() => {
    if (draftQuery.trim() === (search.q ?? '')) return
    const timer = setTimeout(applyDebounced, 300)
    return () => clearTimeout(timer)
  }, [draftQuery, applied, search.q])

  const activeSort = search.sort ?? 'name-asc'
  const hasFilters = Boolean(
    search.q ||
    search.employment === 'former' ||
    (search.sort && search.sort !== 'name-asc'),
  )

  return (
    <form
      noValidate
      aria-label="თანამშრომლების ფილტრები"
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
              <FieldLabel htmlFor={`${id}-query`} className="sr-only">
                თანამშრომლის ძიება
              </FieldLabel>
              <InputGroup className="h-11 rounded-full px-1 md:h-9">
                <InputGroupAddon>
                  <IconSearch aria-hidden="true" />
                </InputGroupAddon>
                <InputGroupInput
                  id={`${id}-query`}
                  name="q"
                  className="h-full"
                  placeholder="სახელი ან მომხმარებლის სახელი"
                  maxLength={100}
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
                  aria-describedby={`${id}-query-error`}
                />
              </InputGroup>
              <FieldError
                id={`${id}-query-error`}
                errors={field.state.meta.errors}
              />
            </Field>
          )}
        </form.Field>

        <Field className="md:w-auto">
          <FieldLabel htmlFor={`${id}-employment`} className="sr-only">
            დასაქმების სტატუსი
          </FieldLabel>
          <EmploymentDirectoryFilter
            id={`${id}-employment`}
            value={search.employment}
            triggerClassName={pillSelectTriggerClass}
            onChange={(employment) => commit({ employment }, false)}
          />
        </Field>

        <Field className="md:w-auto">
          <FieldLabel htmlFor={`${id}-sort`} className="sr-only">
            დალაგება
          </FieldLabel>
          <Select
            items={sortOptions}
            value={activeSort}
            onValueChange={(value) => {
              const parsed = employeeAccountSortSchema.safeParse(value)
              if (parsed.success) commit({ sort: parsed.data }, false)
            }}
          >
            <SelectTrigger
              id={`${id}-sort`}
              aria-label="დალაგება"
              className={pillSelectTriggerClass}
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                {sortOptions.map(({ value, label }) => (
                  <SelectItem key={value} value={value}>
                    {label}
                  </SelectItem>
                ))}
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
              pending.current.clear()
              form.reset({ q: '' })
              onChange(
                {
                  ...search,
                  q: undefined,
                  employment: undefined,
                  sort: undefined,
                  page: 1,
                },
                false,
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
