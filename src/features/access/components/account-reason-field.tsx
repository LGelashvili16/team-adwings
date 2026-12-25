import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from '#/components/ui/field'
import { Textarea } from '#/components/ui/textarea'
import type { ComponentProps } from 'react'

/** Optional note stored with the change in the access history. */
export function AccountReasonField({
  value,
  onChange,
  onBlur,
  errors,
  disabled,
}: {
  value: string
  onChange: (value: string) => void
  onBlur: () => void
  errors: ComponentProps<typeof FieldError>['errors']
  disabled: boolean
}) {
  const invalid = Boolean(errors?.length)
  return (
    <Field data-invalid={invalid}>
      <FieldLabel htmlFor="account-change-reason">მიზეზი</FieldLabel>
      <Textarea
        id="account-change-reason"
        name="reason"
        rows={2}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onBlur={onBlur}
        disabled={disabled}
        aria-invalid={invalid}
        aria-describedby="account-change-reason-hint account-change-reason-error"
      />
      <FieldDescription id="account-change-reason-hint" className="text-xs">
        შეგიძლიათ ცარიელი დატოვოთ. თავად ცვლილება ისტორიაში ყოველთვის ინახება.
      </FieldDescription>
      <FieldError id="account-change-reason-error" errors={errors} />
    </Field>
  )
}
