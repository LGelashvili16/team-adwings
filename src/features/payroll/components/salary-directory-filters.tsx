import { useForm, useStore } from '@tanstack/react-form'
import { IconAdjustmentsHorizontal, IconSearch } from '@tabler/icons-react'
import { PILL_FILTER_SELECT_CLASS } from '#/components/common/filter-reset-button'
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '#/components/ui/accordion'
import { Badge } from '#/components/ui/badge'
import {
  Field,
  FieldGroup,
  FieldLabel,
  FieldError,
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
  salaryDirectorySchema,
  salaryFilterFormSchema,
} from '../salary.schemas'
import type { SalaryDirectorySearch } from '../salary.schemas'

const options = {
  kind: {
    all: 'ყველა ტიპი',
    monthly: 'ყოველთვიური',
    hourly: 'საათობრივი',
    unconfigured: 'განსასაზღვრი',
  },
  status: {
    active: 'აქტიური თანამშრომლები',
    inactive: 'არააქტიური თანამშრომლები',
    all: 'ყველა თანამშრომელი',
  },
  sort: { name: 'სახელით: ა-ჰ', name_desc: 'სახელით: ჰ-ა' },
}
const signature = (search: SalaryDirectorySearch) =>
  JSON.stringify([
    search.page,
    search.q,
    search.kind,
    search.status,
    search.sort,
  ])

export function SalaryDirectoryFilters({
  search,
  onChange,
}: {
  search: SalaryDirectorySearch
  onChange: (value: SalaryDirectorySearch) => void
}) {
  const isMobile = useIsMobile()
  const form = useForm({
    defaultValues: search,
    validators: {
      onSubmit: salaryFilterFormSchema,
      onChange: salaryFilterFormSchema,
    },
    onSubmit: ({ value }) => commit(value),
  })
  const draft = useStore(form.store, (state) => state.values)
  const { claimNavigation } = useUrlFilterForm({
    form,
    appliedKey: signature(search),
    urlValues: search,
    draft,
    isDraftApplied:
      draft.q.trim() === search.q &&
      draft.kind === search.kind &&
      draft.status === search.status &&
      draft.sort === search.sort,
    onDebouncedCommit: commit,
  })
  function commit(value: SalaryDirectorySearch) {
    const parsed = salaryDirectorySchema.safeParse({ ...value, page: 1 })
    if (parsed.success && claimNavigation(signature(parsed.data))) {
      onChange(parsed.data)
    }
  }
  const activeCount =
    (search.q.trim() ? 1 : 0) +
    (search.kind !== 'all' ? 1 : 0) +
    (search.status !== 'active' ? 1 : 0) +
    (search.sort !== 'name' ? 1 : 0)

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
            <FieldLabel htmlFor="salary-search" className="sr-only">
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
                id="salary-search"
                className="h-full"
                placeholder="სახელი, მომხმარებლის სახელი ან თანამდებობა"
                value={field.state.value}
                maxLength={100}
                aria-invalid={!field.state.meta.isValid}
                aria-describedby="salary-search-error"
                onBlur={field.handleBlur}
                onChange={(event) => field.handleChange(event.target.value)}
              />
            </InputGroup>
            <FieldError
              id="salary-search-error"
              errors={field.state.meta.errors}
            />
          </Field>
        )}
      </form.Field>
      {(['kind', 'status', 'sort'] as const).map((name) => (
        <form.Field key={name} name={name}>
          {(field) => (
            <Field className={cn(isMobile ? 'w-full' : 'w-full md:w-auto')}>
              <FieldLabel className="sr-only" htmlFor={`salary-filter-${name}`}>
                {name === 'kind'
                  ? 'ხელფასის ტიპი'
                  : name === 'status'
                    ? 'დასაქმების სტატუსი'
                    : 'დალაგება'}
              </FieldLabel>
              <Select
                value={field.state.value}
                onValueChange={(value) => {
                  const parsed = salaryDirectorySchema.safeParse({
                    ...form.state.values,
                    [name]: value,
                  })
                  if (parsed.success) {
                    form.setFieldValue(name, parsed.data[name])
                    void form.handleSubmit()
                  }
                }}
              >
                <SelectTrigger
                  id={`salary-filter-${name}`}
                  className={PILL_FILTER_SELECT_CLASS}
                >
                  <SelectValue>
                    {
                      Object.entries(options[name]).find(
                        ([value]) => value === field.state.value,
                      )?.[1]
                    }
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    {Object.entries(options[name]).map(([value, label]) => (
                      <SelectItem key={value} value={value}>
                        {label}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
            </Field>
          )}
        </form.Field>
      ))}
    </FieldGroup>
  )

  return (
    <form
      className="w-full"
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
