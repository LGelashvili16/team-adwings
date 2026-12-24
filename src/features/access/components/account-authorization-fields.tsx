import { useId, useState } from 'react'
import {
  Accordion,
  AccordionItem,
  AccordionTrigger,
  AccordionContent,
} from '#/components/ui/accordion'
import { Badge } from '#/components/ui/badge'
import { Card, CardContent } from '#/components/ui/card'
import { Checkbox } from '#/components/ui/checkbox'
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
  FieldSet,
} from '#/components/ui/field'
import { roleLabels } from '#/lib/authorization/permissions'
import type { Role } from '#/lib/authorization/permissions'
import type { ComponentProps } from 'react'

/** Role choice inside employee forms: closed by default, with the chosen roles in its summary. */
export function AccountRoleFields<T extends Role>({
  options,
  value,
  onChange,
  disabled,
  invalid,
  errors,
}: {
  options: ReadonlyArray<T>
  value: Array<T>
  onChange: (value: Array<T>) => void
  disabled: boolean
  invalid: boolean
  errors: ComponentProps<typeof FieldError>['errors']
}) {
  const id = useId()
  const [expanded, setExpanded] = useState(false)
  return (
    <Card>
      <CardContent className="@container">
        <Accordion
          value={invalid || expanded ? ['access'] : []}
          onValueChange={(values) => setExpanded(values.includes('access'))}
        >
          <AccordionItem value="access">
            <AccordionTrigger className="py-0 hover:no-underline">
              <span className="flex min-w-0 flex-col gap-1">
                <span>
                  <span
                    id={`${id}-title`}
                    className="group-hover/accordion-trigger:underline"
                  >
                    სისტემაში წვდომა
                  </span>{' '}
                  <span aria-hidden="true" className="text-destructive">
                    *
                  </span>
                </span>
                {value.length ? (
                  <span className="flex flex-wrap gap-1">
                    {value.map((role) => (
                      <Badge key={role} variant="secondary">
                        {roleLabels[role]}
                      </Badge>
                    ))}
                  </span>
                ) : (
                  <span className="text-xs font-normal text-muted-foreground">
                    აირჩიეთ წვდომა
                  </span>
                )}
              </span>
            </AccordionTrigger>
            <AccordionContent keepMounted className="pt-4 pb-0">
              <FieldSet
                className="min-w-0"
                aria-labelledby={`${id}-title`}
                aria-invalid={invalid}
                aria-describedby={
                  invalid ? `${id}-hint ${id}-error` : `${id}-hint`
                }
                data-invalid={invalid}
              >
                <FieldDescription id={`${id}-hint`}>
                  თანამდებობა აღწერს სამუშაოს. აქ არჩეული წვდომა განსაზღვრავს,
                  რისი ნახვა და მართვა შეუძლია თანამშრომელს სისტემაში.
                </FieldDescription>
                <div className="grid gap-x-4 gap-y-3 @md:grid-cols-2">
                  {options.map((role) => (
                    <Field key={role} orientation="horizontal">
                      <Checkbox
                        id={`${id}-${role}`}
                        className="border-muted-foreground"
                        checked={value.includes(role)}
                        disabled={disabled}
                        onCheckedChange={(checked) =>
                          onChange(
                            checked
                              ? [...value, role]
                              : value.filter((item) => item !== role),
                          )
                        }
                      />
                      <FieldLabel htmlFor={`${id}-${role}`}>
                        {roleLabels[role]}
                      </FieldLabel>
                    </Field>
                  ))}
                </div>
                <FieldError id={`${id}-error`} errors={errors} />
              </FieldSet>
            </AccordionContent>
          </AccordionItem>
        </Accordion>
      </CardContent>
    </Card>
  )
}
