import { useId } from 'react'
import { useForm, useStore } from '@tanstack/react-form'
import { IconSearch } from '@tabler/icons-react'
import { z } from 'zod'
import { FilterResetButton } from '#/components/common/filter-reset-button'
import { MultiChoiceFilter } from '#/components/common/multi-choice-filter'
import { SwitchPill } from '#/components/common/switch-pill'
import { Field, FieldError, FieldLabel } from '#/components/ui/field'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from '#/components/ui/input-group'
import { useUrlFilterForm } from '#/hooks/use-url-filter-form'
import { roleLabels, roleSchema } from '#/lib/authorization/permissions'
import { roleCatalogQuerySchema } from '../../admin-access.schemas'
import { canHideAgreement } from '../../role-catalog'
import type { Role } from '#/lib/authorization/permissions'
import type { RoleCatalogSearch } from '../../admin-access.schemas'

const formSchema = z.object({ q: roleCatalogQuerySchema })
const roleOptions = roleSchema.options.map((role) => ({
  value: role,
  label: roleLabels[role],
}))
const allRolesLabel = 'ყველა როლი'
const summarize = (roles: ReadonlyArray<Role>) =>
  roles.length === roleSchema.options.length
    ? allRolesLabel
    : roles.length === 1
      ? roleLabels[roles[0]]
      : `${roles.length} როლი`
const summaries = [allRolesLabel, ...roleOptions.map((option) => option.label)]

export function RoleComparisonFilters({
  search,
  onChange,
}: {
  search: RoleCatalogSearch
  onChange: (search: RoleCatalogSearch, replace: boolean) => void
}) {
  const id = useId()
  const roles = search.roles ?? roleSchema.options
  const urlValues = { q: search.q ?? '' }
  const form = useForm({
    defaultValues: urlValues,
    validators: { onChange: formSchema, onSubmit: formSchema },
    onSubmit: ({ value }) => commitQuery(value.q, false),
  })
  const draft = useStore(form.store, (state) => state.values.q)
  const { claimNavigation, resetDraft } = useUrlFilterForm({
    form,
    appliedKey: urlValues.q,
    urlValues,
    draft,
    isDraftApplied: draft.trim() === urlValues.q,
    onDebouncedCommit: (q) => commitQuery(q, true),
  })
  function commitQuery(value: string, replace: boolean) {
    const parsed = roleCatalogQuerySchema.safeParse(value)
    if (!parsed.success || !claimNavigation(parsed.data)) return
    onChange({ ...search, q: parsed.data || undefined }, replace)
  }
  return (
    <form
      noValidate
      role="search"
      aria-label="უფლებების ფილტრი"
      className="flex flex-col gap-control-gap md:flex-row md:flex-wrap md:items-start"
      onSubmit={(event) => {
        event.preventDefault()
        void form.handleSubmit()
      }}
    >
      <form.Field name="q">
        {(field) => (
          <Field
            className="min-w-0 md:w-64"
            data-invalid={!field.state.meta.isValid}
          >
            <FieldLabel htmlFor={`${id}-query`} className="sr-only">
              უფლების ძიება
            </FieldLabel>
            <InputGroup className="h-control-md rounded-full px-1">
              <InputGroupAddon>
                <IconSearch
                  className="size-icon-sm md:size-icon-md"
                  aria-hidden="true"
                />
              </InputGroupAddon>
              <InputGroupInput
                id={`${id}-query`}
                name="q"
                className="h-full"
                placeholder="უფლების ძიება"
                value={field.state.value}
                onBlur={field.handleBlur}
                onChange={(event) => field.handleChange(event.target.value)}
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
      <Field className="w-full md:w-auto">
        <FieldLabel htmlFor={`${id}-roles`} className="sr-only">
          შესადარებელი როლები
        </FieldLabel>
        <MultiChoiceFilter
          id={`${id}-roles`}
          allLabel={allRolesLabel}
          summary={summarize(roles)}
          summaries={summaries}
          options={roleOptions}
          value={roles}
          onChange={(next) =>
            onChange(
              {
                ...search,
                roles:
                  next.length === roleSchema.options.length ? undefined : next,
              },
              false,
            )
          }
        />
      </Field>
      {canHideAgreement(roles) ? (
        <SwitchPill
          id={`${id}-different`}
          label="მხოლოდ განსხვავებები"
          checked={search.different ?? false}
          onCheckedChange={(checked) =>
            onChange({ ...search, different: checked || undefined }, false)
          }
        />
      ) : null}
      {search.q || search.roles ? (
        <FilterResetButton
          onClick={() => {
            resetDraft({ q: '' })
            onChange(
              {
                ...search,
                q: undefined,
                roles: undefined,
                different: undefined,
              },
              false,
            )
          }}
        />
      ) : null}
    </form>
  )
}
