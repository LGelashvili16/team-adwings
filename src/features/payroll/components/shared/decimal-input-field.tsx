import type { ReactNode } from 'react'
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from '#/components/ui/field'
import { Input } from '#/components/ui/input'

type FieldErrors = Array<{ message?: string } | undefined>

/**
 * Labelled decimal or duration input wired to a TanStack Form field's value, blur and
 * validation state. The optional description and the error message are linked
 * to the input through `aria-describedby`.
 */
export function DecimalInputField({
  id,
  label,
  required = false,
  readOnly = false,
  inputClassName = 'tabular-nums',
  description,
  inputMode = 'decimal',
  placeholder,
  value,
  isValid,
  errors,
  onChange,
  onBlur,
}: {
  id: string
  label: ReactNode
  required?: boolean
  readOnly?: boolean
  inputClassName?: string
  description?: ReactNode
  /** Numeric keypad for `სს:წწ` durations; decimal for amounts. */
  inputMode?: 'decimal' | 'numeric'
  placeholder?: string
  value: string
  isValid: boolean
  errors: FieldErrors
  onChange: (value: string) => void
  onBlur: () => void
}) {
  const descriptionId = description ? `${id}-help` : undefined
  const errorId = `${id}-error`
  const describedBy =
    [descriptionId, isValid ? undefined : errorId].filter(Boolean).join(' ') ||
    undefined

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
        inputMode={inputMode}
        placeholder={placeholder}
        className={inputClassName}
        required={required}
        readOnly={readOnly}
        value={value}
        onBlur={onBlur}
        onChange={(event) => onChange(event.target.value)}
        aria-invalid={!isValid}
        aria-describedby={describedBy}
      />
      {description ? (
        <FieldDescription id={descriptionId}>{description}</FieldDescription>
      ) : null}
      <FieldError id={errorId} errors={errors} />
    </Field>
  )
}
