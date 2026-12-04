import { Field, FieldError, FieldLabel } from '#/components/ui/field'
import { Input } from '#/components/ui/input'

type FieldErrors = Array<{ message?: string } | undefined>

/** Labelled decimal input wired to a TanStack Form field's value, blur and validation state. */
export function DecimalInputField({
  id,
  label,
  required = false,
  value,
  isValid,
  errors,
  onChange,
  onBlur,
}: {
  id: string
  label: string
  required?: boolean
  value: string
  isValid: boolean
  errors: FieldErrors
  onChange: (value: string) => void
  onBlur: () => void
}) {
  return (
    <Field data-invalid={!isValid}>
      <FieldLabel htmlFor={id}>
        {label}
        {required ? (
          <>
            {' '}
            <span aria-hidden="true">*</span>
          </>
        ) : null}
      </FieldLabel>
      <Input
        id={id}
        inputMode="decimal"
        className="tabular-nums"
        value={value}
        onBlur={onBlur}
        onChange={(event) => onChange(event.target.value)}
        aria-invalid={!isValid}
      />
      <FieldError errors={errors} />
    </Field>
  )
}
