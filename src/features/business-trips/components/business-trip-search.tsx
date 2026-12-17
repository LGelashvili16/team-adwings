import { useForm, useStore } from '@tanstack/react-form'
import { IconSearch, IconX } from '@tabler/icons-react'
import { AppSelect } from '#/components/common/app-select'
import {
  FilterResetButton,
  PILL_FILTER_SELECT_CLASS,
} from '#/components/common/filter-reset-button'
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
import { useUrlFilterForm } from '#/hooks/use-url-filter-form'
import { businessTripSearchSchema } from '../business-trips.schemas'
import type { BusinessTripSearch as Search } from '../business-trips.schemas'

const statuses = [
  { value: 'active', label: 'აქტიური' },
  { value: 'cancelled', label: 'გაუქმებული' },
  { value: 'all', label: 'ყველა' },
]

const filterSchema = businessTripSearchSchema
  .pick({ q: true, status: true })
  .required()

const signature = (search: Search) =>
  JSON.stringify([search.page ?? 1, search.q ?? '', search.status ?? 'active'])

/** Debounced title, place and name search plus the status filter, kept in the URL. */
export function BusinessTripSearch({
  search,
  onChange,
}: {
  search: Search
  onChange: (next: Search, replace: boolean) => void
}) {
  const urlValues = { q: search.q ?? '', status: search.status ?? 'active' }
  const form = useForm({
    defaultValues: urlValues,
    validators: { onChange: filterSchema, onSubmit: filterSchema },
    onSubmit: ({ value }) => commit(value, false),
  })
  const draft = useStore(form.store, (state) => state.values)
  const { claimNavigation, resetDraft } = useUrlFilterForm({
    form,
    appliedKey: signature(search),
    urlValues,
    draft,
    isDraftApplied:
      draft.q.trim() === urlValues.q && draft.status === urlValues.status,
    onDebouncedCommit: (value) => commit(value, true),
  })
  function commit(value: Search, replace: boolean) {
    const result = businessTripSearchSchema.safeParse(value)
    if (!result.success) return
    const next = { ...search, ...result.data, page: 1 }
    if (claimNavigation(signature(next))) onChange(next, replace)
  }
  const filtered = Boolean(
    search.q || (search.status && search.status !== 'active'),
  )

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault()
        void form.handleSubmit()
      }}
    >
      <FieldGroup className="flex flex-col gap-control-gap md:flex-row md:flex-wrap md:items-start">
        <form.Field name="q">
          {(field) => (
            <Field
              className="w-full min-w-0 md:w-80"
              data-invalid={!field.state.meta.isValid}
            >
              <FieldLabel htmlFor="business-trip-search" className="sr-only">
                მივლინებების ძიება
              </FieldLabel>
              <InputGroup className="h-control-md rounded-full px-1">
                <InputGroupAddon>
                  <IconSearch
                    className="size-icon-sm md:size-icon-md"
                    aria-hidden="true"
                  />
                </InputGroupAddon>
                <InputGroupInput
                  id="business-trip-search"
                  className="h-full"
                  placeholder="დასახელება, ადგილი ან თანამშრომელი"
                  value={field.state.value}
                  onChange={(event) => field.handleChange(event.target.value)}
                  onBlur={field.handleBlur}
                  aria-invalid={!field.state.meta.isValid}
                  aria-describedby="business-trip-search-error"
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
                id="business-trip-search-error"
                errors={field.state.meta.errors}
              />
            </Field>
          )}
        </form.Field>
        <form.Field name="status">
          {(field) => (
            <Field className="w-full md:w-auto">
              <FieldLabel htmlFor="business-trip-status" className="sr-only">
                მივლინების სტატუსი
              </FieldLabel>
              <AppSelect
                id="business-trip-status"
                value={field.state.value}
                items={statuses}
                triggerClassName={PILL_FILTER_SELECT_CLASS}
                onChange={(value) => {
                  const parsed =
                    businessTripSearchSchema.shape.status.safeParse(value)
                  if (parsed.success && parsed.data) {
                    field.handleChange(parsed.data)
                    commit({ ...form.state.values, status: parsed.data }, false)
                  }
                }}
              />
            </Field>
          )}
        </form.Field>
        {filtered ? (
          <FilterResetButton
            onClick={() => {
              resetDraft({ q: '', status: 'active' })
              onChange({ page: 1 }, false)
            }}
          />
        ) : null}
      </FieldGroup>
    </form>
  )
}
