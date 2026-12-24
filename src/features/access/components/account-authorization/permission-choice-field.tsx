import { IconCheck, IconMinus } from '@tabler/icons-react'
import { cn } from 'cn'
import { Field, FieldLabel } from '#/components/ui/field'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#/components/ui/select'
import { roleLabels } from '#/lib/authorization/permissions'
import {
  chooseExceptions,
  permissionOutcome,
} from '../../account-authorization.rules'
import { permissionLabels } from '../../admin-access.content'
import type { AccountAuthorization } from '../../account-authorization.rules'
import type {
  Permission,
  PermissionOverrides,
} from '#/lib/authorization/permissions'

/** One permission: whether the account has it, why, and the choice that changes it. */
export function PermissionChoiceField({
  permission,
  authorization,
  onChange,
  disabled,
}: {
  permission: Permission
  authorization: AccountAuthorization
  onChange: (value: PermissionOverrides) => void
  disabled: boolean
}) {
  const outcome = permissionOutcome(authorization, permission)
  const { choice, granted, grantingRoles, canAllow } = outcome
  const byRole = grantingRoles.length > 0
  const choices = [
    {
      value: 'inherit',
      label: 'როლის მიხედვით',
      description: byRole
        ? 'ჩართულია, სანამ როლი ამ უფლებას იძლევა.'
        : 'გამორთულია, სანამ როლი ამ უფლებას არ იძლევა.',
      disabled: false,
    },
    {
      value: 'allow',
      label: 'ყოველთვის ჩართული',
      description: canAllow
        ? 'ამ ადამიანს ექნება, თუნდაც როლი არ იძლეოდეს.'
        : 'მიუწვდომელია: ამ უფლებას მხოლოდ როლი იძლევა.',
      disabled: !canAllow,
    },
    {
      value: 'deny',
      label: 'ყოველთვის გამორთული',
      description: 'ამ ადამიანს არ ექნება, თუნდაც როლი იძლეოდეს.',
      disabled: false,
    },
  ]
  const source =
    choice === 'deny'
      ? 'ცალკე გამორთულია'
      : choice === 'allow'
        ? granted
          ? 'ცალკე ჩართულია'
          : 'არ მოქმედებს: ამ უფლებას მხოლოდ როლი იძლევა'
        : byRole
          ? `როლიდან: ${grantingRoles.map((role) => roleLabels[role]).join(', ')}`
          : canAllow
            ? 'როლი არ იძლევა'
            : 'მხოლოდ როლი იძლევა'
  const StateIcon = granted ? IconCheck : IconMinus
  return (
    <Field
      data-disabled={disabled}
      className="gap-2 py-2.5 sm:grid sm:grid-cols-[1fr_13.5rem] sm:items-center sm:gap-4"
    >
      <div className="flex min-w-0 items-start gap-2.5">
        <StateIcon
          className={cn(
            'mt-0.5 size-icon-md shrink-0',
            granted ? 'text-badge-green-foreground' : 'text-muted-foreground',
          )}
          aria-hidden="true"
        />
        <div className="flex min-w-0 flex-col gap-0.5">
          <FieldLabel htmlFor={`permission-${permission}`}>
            {permissionLabels[permission]}
          </FieldLabel>
          <span
            id={`permission-${permission}-state`}
            className={cn(
              'text-xs',
              choice === 'inherit'
                ? 'text-muted-foreground'
                : 'font-medium text-foreground',
            )}
          >
            <span className="sr-only">{granted ? 'აქვს. ' : 'არ აქვს. '}</span>
            {source}
          </span>
        </div>
      </div>
      <Select
        value={choice}
        items={choices}
        disabled={disabled}
        onValueChange={(next) => {
          if (next === 'allow' || next === 'deny' || next === 'inherit')
            onChange(
              chooseExceptions(
                authorization.permissionOverrides,
                permission,
                next,
              ),
            )
        }}
      >
        <SelectTrigger
          id={`permission-${permission}`}
          className="w-full dark:shadow-control-raised dark:active:shadow-control-pressed"
          aria-describedby={`permission-${permission}-state`}
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent align="end" alignItemWithTrigger={false}>
          <SelectGroup>
            {choices.map((item) => (
              <SelectItem
                key={item.value}
                value={item.value}
                disabled={item.disabled}
                className="py-2"
              >
                <span className="flex max-w-64 flex-col gap-0.5 whitespace-normal">
                  <span className="font-medium">{item.label}</span>
                  <span className="text-caption text-pretty">
                    {item.description}
                  </span>
                </span>
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
    </Field>
  )
}
