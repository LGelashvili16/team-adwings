import { Field, FieldError, FieldLabel } from '#/components/ui/field'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#/components/ui/select'
import { Textarea } from '#/components/ui/textarea'
import {
  employmentEndTypeLabels,
  employmentEndTypeSchema,
  employmentEndTypes,
} from '../employment.schemas'
import type { EmploymentEndType } from '../employment.schemas'

export type FieldErrors = Array<{ message?: string } | undefined>
export type FieldState<T> = {
  value: T
  isValid: boolean
  errors: FieldErrors
  onChange: (value: T) => void
  onBlur: () => void
}

/** Required termination grounds. Choosing anything other than a company ending clears a typed compensation. */
export function EndTypeField({
  value,
  isValid,
  errors,
  onChange,
  onBlur,
}: FieldState<EmploymentEndType | ''>) {
  return (
    <Field data-invalid={!isValid}>
      <FieldLabel htmlFor="departure-endType">
        დასრულების საფუძველი <span aria-hidden="true">*</span>
      </FieldLabel>
      <Select
        value={value || null}
        onValueChange={(next) => {
          const parsed = employmentEndTypeSchema.safeParse(next)
          if (parsed.success) onChange(parsed.data)
        }}
        onOpenChange={(open) => {
          if (!open) onBlur()
        }}
      >
        <SelectTrigger
          id="departure-endType"
          className="w-full"
          aria-required="true"
          aria-invalid={!isValid}
          aria-describedby={isValid ? undefined : 'departure-endType-error'}
        >
          <SelectValue>
            {value ? (
              employmentEndTypeLabels[value]
            ) : (
              <span className="text-muted-foreground">აირჩიეთ საფუძველი</span>
            )}
          </SelectValue>
        </SelectTrigger>
        <SelectContent>
          <SelectGroup>
            {employmentEndTypes.map((type) => (
              <SelectItem key={type} value={type}>
                {employmentEndTypeLabels[type]}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
      <FieldError id="departure-endType-error" errors={errors} />
    </Field>
  )
}

/** Optional free-text note kept in the employment and access audit. */
export function DepartureNoteField({
  value,
  isValid,
  errors,
  onChange,
  onBlur,
}: FieldState<string>) {
  return (
    <Field data-invalid={!isValid}>
      <FieldLabel htmlFor="departure-reason">შენიშვნა</FieldLabel>
      <Textarea
        id="departure-reason"
        className="min-h-20"
        maxLength={450}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onBlur={onBlur}
        aria-invalid={!isValid}
        aria-describedby={isValid ? undefined : 'departure-reason-error'}
      />
      <FieldError id="departure-reason-error" errors={errors} />
    </Field>
  )
}
