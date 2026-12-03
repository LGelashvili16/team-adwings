import { useEffect } from 'react'
import { useForm } from '@tanstack/react-form'
import { IconSearch, IconX } from '@tabler/icons-react'
import { z } from 'zod'
import { Field, FieldError, FieldLabel } from '#/components/ui/field'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from '#/components/ui/input-group'
import { gpsSearchText } from '../gps.schemas'
import type { GpsSearch } from '../gps.schemas'

const searchFormSchema = z.object({ q: gpsSearchText })

export function GpsDeviceSearch({
  search,
  onSearch,
}: {
  search: GpsSearch
  onSearch: (search: GpsSearch, replace?: boolean) => void
}) {
  const form = useForm({
    defaultValues: { q: search.q },
    validators: { onChange: searchFormSchema },
  })
  useEffect(() => {
    form.reset({ q: search.q })
  }, [form, search.q])
  return (
    <form.Field name="q">
      {(field) => (
        <SearchInput
          value={field.state.value}
          onValue={field.handleChange}
          errors={field.state.meta.errors}
          onCommit={(q) => {
            if (q !== search.q) onSearch({ q }, true)
          }}
        />
      )}
    </form.Field>
  )
}

function SearchInput({
  value,
  onValue,
  onCommit,
  errors,
}: {
  value: string
  onValue: (value: string) => void
  onCommit: (value: string) => void
  errors: Array<{ message: string } | undefined>
}) {
  useEffect(() => {
    const parsed = gpsSearchText.safeParse(value)
    if (!parsed.success) return
    const timer = setTimeout(() => onCommit(parsed.data), 300)
    return () => clearTimeout(timer)
  }, [value, onCommit])
  return (
    <Field
      className="w-full min-w-0 md:w-72"
      data-invalid={errors.length > 0}
    >
      <FieldLabel htmlFor="gps-search" className="sr-only">
        მოწყობილობის ძიება
      </FieldLabel>
      <InputGroup className="h-control-md rounded-full px-1">
        <InputGroupAddon>
          <IconSearch
            className="size-icon-sm md:size-icon-md"
            aria-hidden="true"
          />
        </InputGroupAddon>
        <InputGroupInput
          id="gps-search"
          type="search"
          className="h-full"
          placeholder="ძიება"
          value={value}
          onChange={(e) => onValue(e.target.value)}
          maxLength={80}
          aria-invalid={errors.length > 0}
          aria-describedby="gps-search-error"
        />
        {value ? (
          <InputGroupAddon align="inline-end">
            <InputGroupButton
              size="icon-xs"
              className="rounded-full"
              aria-label="ძიების გასუფთავება"
              onClick={() => {
                onValue('')
                onCommit('')
              }}
            >
              <IconX aria-hidden="true" />
            </InputGroupButton>
          </InputGroupAddon>
        ) : null}
      </InputGroup>
      <FieldError id="gps-search-error" errors={errors} />
    </Field>
  )
}
