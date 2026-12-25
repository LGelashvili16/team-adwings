import { useState } from 'react'
import { IconRotate } from '@tabler/icons-react'
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '#/components/ui/accordion'
import { Badge } from '#/components/ui/badge'
import { Button } from '#/components/ui/button'
import {
  FieldDescription,
  FieldError,
  FieldLegend,
  FieldSet,
} from '#/components/ui/field'
import { hasPermission } from '#/lib/authorization/permissions'
import { permissionGroups } from '../../permission-groups'
import { PermissionChoiceField } from './permission-choice-field'
import type { AccountAuthorization } from '../../account-authorization.rules'
import type { PermissionGroup } from '../../permission-groups'
import type { PermissionOverrides } from '#/lib/authorization/permissions'
import type { ComponentProps } from 'react'

const exceptionCount = (
  group: Pick<PermissionGroup, 'permissions'>,
  { allow, deny }: PermissionOverrides,
) =>
  group.permissions.filter(
    (permission) => allow.includes(permission) || deny.includes(permission),
  ).length

/** Permissions by business area. Roles fill them in; each can be fixed on or off for one account. */
export function PermissionChoices({
  authorization,
  onChange,
  disabled,
  errors,
}: {
  authorization: AccountAuthorization
  onChange: (value: PermissionOverrides) => void
  disabled: boolean
  errors: ComponentProps<typeof FieldError>['errors']
}) {
  const overrides = authorization.permissionOverrides
  const exceptions = overrides.allow.length + overrides.deny.length
  // Areas that already hold individual choices start open; the rest stay one line each.
  const [openAreas, setOpenAreas] = useState<Array<string>>(() =>
    permissionGroups
      .filter((group) => exceptionCount(group, overrides) > 0)
      .map((group) => group.id),
  )
  return (
    <FieldSet className="min-w-0 gap-3" aria-describedby="permissions-hint">
      <FieldLegend className="mb-1 text-card-title">უფლებები</FieldLegend>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <FieldDescription id="permissions-hint" className="min-w-0 flex-1">
          უფლებებს არჩეული როლი განსაზღვრავს. შეცვალეთ მხოლოდ ის, რაც ამ
          ადამიანს როლისგან განსხვავებულად სჭირდება.
        </FieldDescription>
        {exceptions ? (
          <Button
            type="button"
            size="sm"
            variant="outline"
            depth="raised"
            disabled={disabled}
            onClick={() => onChange({ allow: [], deny: [] })}
          >
            <IconRotate data-icon="inline-start" aria-hidden="true" />
            ყველა როლის მიხედვით
          </Button>
        ) : null}
      </div>
      <Accordion
        multiple
        value={openAreas}
        onValueChange={setOpenAreas}
        className="rounded-xl border bg-card"
      >
        {permissionGroups.map((group: PermissionGroup) => {
          const own = exceptionCount(group, overrides)
          const granted = group.permissions.filter((permission) =>
            hasPermission(authorization, permission),
          ).length
          return (
            <AccordionItem key={group.id} value={group.id}>
              <AccordionTrigger className="items-center gap-2.5 px-3 py-3 hover:no-underline">
                <group.icon
                  className="size-icon-md shrink-0 text-muted-foreground"
                  aria-hidden="true"
                />
                <span className="min-w-0 flex-1">{group.label}</span>
                {own ? (
                  <Badge variant="blue" className="tabular-nums">
                    {own} ცალკე
                  </Badge>
                ) : null}
                <span className="shrink-0 text-xs font-normal text-muted-foreground tabular-nums">
                  {granted} / {group.permissions.length}
                </span>
              </AccordionTrigger>
              <AccordionContent className="divide-y divide-border/60 px-3 pt-0 pb-1.5">
                {group.permissions.map((permission) => (
                  <PermissionChoiceField
                    key={permission}
                    permission={permission}
                    authorization={authorization}
                    onChange={onChange}
                    disabled={disabled}
                  />
                ))}
              </AccordionContent>
            </AccordionItem>
          )
        })}
      </Accordion>
      <FieldError errors={errors} />
    </FieldSet>
  )
}
