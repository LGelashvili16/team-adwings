import { useId } from 'react'
import { Checkbox } from '#/components/ui/checkbox'
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldLabel,
  FieldLegend,
  FieldSet,
  FieldTitle,
} from '#/components/ui/field'
import { roleLabels, roleSchema } from '#/lib/authorization/permissions'
import { roleDescriptions, roleIcons } from '../../role-catalog'
import type { Role } from '#/lib/authorization/permissions'
import type { ComponentProps } from 'react'

/** Every role as a selectable card that says what the role is for. */
export function RoleChoiceCards({
  value,
  onChange,
  canAssignOwner,
  disabled,
  errors,
}: {
  value: Array<Role>
  onChange: (value: Array<Role>) => void
  canAssignOwner: boolean
  disabled: boolean
  errors: ComponentProps<typeof FieldError>['errors']
}) {
  const id = useId()
  const invalid = Boolean(errors?.length)
  return (
    <FieldSet
      className="min-w-0 gap-3"
      data-invalid={invalid}
      aria-invalid={invalid}
      aria-describedby={invalid ? `${id}-hint ${id}-error` : `${id}-hint`}
    >
      <FieldLegend className="mb-2.5 text-card-title">
        როლები{' '}
        <span aria-hidden="true" className="text-destructive">
          *
        </span>
      </FieldLegend>
      <FieldDescription id={`${id}-hint`}>
        რამდენიმე როლის არჩევისას მათი უფლებები ჯამდება.
      </FieldDescription>
      <div className="grid gap-2 sm:grid-cols-2">
        {roleSchema.options.map((role) => {
          const Icon = roleIcons[role]
          const locked = role === 'owner' && !canAssignOwner
          return (
            <FieldLabel key={role} htmlFor={`${id}-${role}`}>
              <Field
                orientation="horizontal"
                data-disabled={disabled || locked}
                className="h-full"
              >
                <Icon
                  className="mt-0.5 size-icon-lg shrink-0 text-muted-foreground"
                  aria-hidden="true"
                />
                <FieldContent>
                  <FieldTitle>{roleLabels[role]}</FieldTitle>
                  <FieldDescription
                    id={`${id}-${role}-description`}
                    className="text-xs text-pretty"
                  >
                    {locked
                      ? 'ამ როლს მხოლოდ მფლობელი ანიჭებს.'
                      : roleDescriptions[role]}
                  </FieldDescription>
                </FieldContent>
                <Checkbox
                  id={`${id}-${role}`}
                  className="border-muted-foreground"
                  aria-label={roleLabels[role]}
                  aria-describedby={`${id}-${role}-description`}
                  checked={value.includes(role)}
                  disabled={disabled || locked}
                  onCheckedChange={(checked) =>
                    onChange(
                      checked
                        ? [...value, role]
                        : value.filter((item) => item !== role),
                    )
                  }
                />
              </Field>
            </FieldLabel>
          )
        })}
      </div>
      <FieldError id={`${id}-error`} errors={errors} />
    </FieldSet>
  )
}
