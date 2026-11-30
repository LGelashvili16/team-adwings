import { z } from 'zod'
import { useForm } from '@tanstack/react-form'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  IconAlertTriangle,
  IconBan,
  IconDeviceDesktopCheck,
  IconFingerprint,
  IconInfoCircle,
  IconNetwork,
  IconPlus,
  IconShieldCheck,
  IconWorld,
  IconX,
} from '@tabler/icons-react'
import { toast } from 'sonner'
import {
  Card,
  CardAction,
  CardContent,
  CardHeader,
  CardTitle,
} from '#/components/ui/card'
import { Alert, AlertAction, AlertDescription } from '#/components/ui/alert'
import { Badge } from '#/components/ui/badge'
import { Button } from '#/components/ui/button'
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from '#/components/ui/field'
import { Separator } from '#/components/ui/separator'
import { Textarea } from '#/components/ui/textarea'
import { Switch } from '#/components/ui/switch'
import { Skeleton } from '#/components/ui/skeleton'
import { cn } from '#/lib/utils'
import { securityPolicyOptions } from '../attendance-security.queries'
import { updateAttendanceSecurityPolicy } from '../attendance-security.functions'
import {
  exactIpSchema,
  parseIpLines,
  securityPolicySchema,
} from '../attendance-security.schemas'
import { SecuritySubmit } from './security-controls'

const IP_VALIDATION_ERROR =
  'მიუთითეთ მაქსიმუმ 100 ზუსტი IPv4 ან IPv6 მისამართი, გამოყოფილი მძიმით ან ახალი ხაზით.'

const policyFormSchema = securityPolicySchema
  .omit({
    allowedIps: true,
    blockedIps: true,
  })
  .extend({
    browserApprovalRequired:
      securityPolicySchema.shape.browserApprovalRequired.removeDefault(),
    allowedIpsText: z.string().max(10000, 'სია ზედმეტად დიდია.'),
    blockedIpsText: z.string().max(10000, 'სია ზედმეტად დიდია.'),
  })
  .superRefine((value, ctx) => {
    if (value.passkeyRequired && !value.browserApprovalRequired)
      ctx.addIssue({
        code: 'custom',
        path: ['passkeyRequired'],
        message: 'Passkey-ისთვის ტოკენით გადამოწმებაც ჩართული უნდა იყოს.',
      })
    for (const [field, schema] of [
      ['allowedIpsText', securityPolicySchema.shape.allowedIps],
      ['blockedIpsText', securityPolicySchema.shape.blockedIps],
    ] as const) {
      if (!schema.safeParse(parseIpLines(value[field])).success)
        ctx.addIssue({
          code: 'custom',
          path: [field],
          message: IP_VALIDATION_ERROR,
        })
    }
  })

type PolicyWithCurrentIp = z.infer<typeof securityPolicySchema> & {
  currentIp?: string | null
}

function appendIp(currentText: string, ip: string) {
  const existing = parseIpLines(currentText)
  if (existing.includes(ip)) return currentText
  return [...existing, ip].join('\n')
}

function removeIp(currentText: string, target: string) {
  return parseIpLines(currentText)
    .filter((entry) => entry !== target)
    .join('\n')
}

function IpChips({
  entries,
  tone,
  onRemove,
}: {
  entries: string[]
  tone: 'allowed' | 'blocked'
  onRemove: (ip: string) => void
}) {
  if (!entries.length) return null
  return (
    <div
      className="flex flex-wrap gap-1.5 pt-1"
      aria-label={
        tone === 'allowed'
          ? 'დამატებული დაშვებული IP მისამართები'
          : 'დამატებული დაბლოკილი IP მისამართები'
      }
    >
      {entries.map((entry) => {
        const valid = exactIpSchema.safeParse(entry).success
        return (
          <Badge
            key={entry}
            variant={!valid ? 'red' : tone === 'blocked' ? 'red' : 'secondary'}
            className={cn(
              'h-6 gap-1 pr-1 pl-2 font-mono text-xs font-normal',
              !valid && 'ring-1 ring-destructive/40',
            )}
          >
            <span>{entry}</span>
            <button
              type="button"
              onClick={() => onRemove(entry)}
              aria-label={`${entry}-ის წაშლა`}
              className="inline-flex size-4 cursor-pointer items-center justify-center rounded-full transition-colors hover:bg-foreground/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none"
            >
              <IconX className="size-3" aria-hidden="true" />
            </button>
          </Badge>
        )
      })}
    </div>
  )
}

export function SecurityPolicy({ actorId }: { actorId: string }) {
  const query = useQuery(securityPolicyOptions(actorId))
  return (
    <div className="w-full">
      {query.isPending ? (
        <div
          role="status"
          aria-busy="true"
          aria-label="წესები იტვირთება"
          className="flex flex-col gap-6"
        >
          <Skeleton
            className="h-48 rounded-xl motion-reduce:animate-none"
            aria-hidden="true"
          />
          <Skeleton
            className="h-96 rounded-xl motion-reduce:animate-none"
            aria-hidden="true"
          />
          <Skeleton
            className="h-16 rounded-xl motion-reduce:animate-none"
            aria-hidden="true"
          />
        </div>
      ) : query.data?.ok ? (
        <PolicyForm key={query.data.value.revision} policy={query.data.value} />
      ) : (
        <Alert variant="destructive">
          <IconAlertTriangle aria-hidden="true" />
          <AlertDescription>
            უსაფრთხოების წესები ვერ ჩაიტვირთა.
          </AlertDescription>
          <AlertAction>
            <Button
              type="button"
              variant="outline"
              size="xs"
              depth="raised"
              onClick={() => void query.refetch()}
            >
              ხელახლა ცდა
            </Button>
          </AlertAction>
        </Alert>
      )}
    </div>
  )
}

function PolicyForm({ policy }: { policy: PolicyWithCurrentIp }) {
  const client = useQueryClient()
  const currentIp = policy.currentIp ?? null
  const form = useForm({
    defaultValues: {
      browserApprovalRequired: policy.browserApprovalRequired,
      passkeyRequired: policy.passkeyRequired,
      ipRestrictionEnabled: policy.ipRestrictionEnabled,
      allowedIpsText: policy.allowedIps.join('\n'),
      blockedIpsText: policy.blockedIps.join('\n'),
      revision: policy.revision,
    },
    validators: { onSubmit: policyFormSchema },
    onSubmit: async ({ value }) => {
      const result = await updateAttendanceSecurityPolicy({
        data: securityPolicySchema.parse({
          ...value,
          allowedIps: parseIpLines(value.allowedIpsText),
          blockedIps: parseIpLines(value.blockedIpsText),
        }),
      }).catch(() => null)
      if (!result?.ok) {
        toast.error(result?.message ?? 'წესები ვერ შეინახა.')
        return
      }
      toast.success('უსაფრთხოების წესები შენახულია.')
      await client.invalidateQueries({ queryKey: ['attendance-security'] })
    },
  })

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault()
        void form.handleSubmit()
      }}
    >
      <FieldGroup className="gap-6">
        <Card>
          <CardHeader className="border-b pb-4">
            <CardTitle className="flex items-center gap-2.5">
              <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                <IconFingerprint className="size-4" aria-hidden="true" />
              </span>
              დასწრების დადასტურება
            </CardTitle>
            <CardAction>
              <form.Subscribe
                selector={(state) => ({
                  browser: state.values.browserApprovalRequired,
                  passkey: state.values.passkeyRequired,
                })}
              >
                {({ browser, passkey }) => (
                  <Badge
                    variant={
                      browser && passkey
                        ? 'purple'
                        : browser
                          ? 'blue'
                          : 'secondary'
                    }
                  >
                    {browser && passkey
                      ? 'Token + Passkey'
                      : browser
                        ? 'Token'
                        : 'გამორთულია'}
                  </Badge>
                )}
              </form.Subscribe>
            </CardAction>
          </CardHeader>
          <CardContent className="pt-5">
            <div className="grid gap-4 lg:grid-cols-2">
              <form.Field name="browserApprovalRequired">
                {(field) => (
                  <div
                    className={cn(
                      'rounded-xl border p-4 transition-colors motion-reduce:transition-none',
                      field.state.value
                        ? 'border-border bg-muted/30'
                        : 'border-border/70 bg-muted/15',
                    )}
                  >
                    <Field
                      orientation="horizontal"
                      className="items-start gap-4"
                      data-invalid={!field.state.meta.isValid}
                    >
                      <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-lg border border-border/60 bg-background text-muted-foreground">
                        <IconDeviceDesktopCheck
                          className="size-4"
                          aria-hidden="true"
                        />
                      </span>
                      <FieldContent>
                        <FieldLabel htmlFor="browser-approval-required">
                          ტოკენით გადამოწმება
                        </FieldLabel>
                        <FieldDescription id="browser-approval-help">
                          ბრაუზერი ავტომატურად აქტიურდება HR-ის დადასტურების
                          შემდეგ. გამორთვისას მოწყობილობისა და Passkey-ის
                          შემოწმება აღარ მოითხოვება. ქსელის წესები კვლავ
                          მოქმედებს.
                        </FieldDescription>
                        <FieldError
                          id="browser-approval-error"
                          errors={field.state.meta.errors}
                        />
                      </FieldContent>
                      <Switch
                        id="browser-approval-required"
                        checked={field.state.value}
                        onCheckedChange={(checked) => {
                          field.handleChange(checked)
                          if (!checked)
                            form.setFieldValue('passkeyRequired', false)
                        }}
                        onBlur={field.handleBlur}
                        aria-invalid={!field.state.meta.isValid}
                        aria-describedby="browser-approval-help browser-approval-error"
                      />
                    </Field>
                  </div>
                )}
              </form.Field>

              <form.Subscribe
                selector={(state) => state.values.browserApprovalRequired}
              >
                {(browserEnabled) => (
                  <form.Field name="passkeyRequired">
                    {(field) => (
                      <div
                        className={cn(
                          'rounded-xl border p-4 transition-colors motion-reduce:transition-none',
                          !browserEnabled
                            ? 'border-border/60 bg-muted/10 opacity-70'
                            : field.state.value
                              ? 'border-border bg-muted/30'
                              : 'border-border/70 bg-muted/15',
                        )}
                      >
                        <Field
                          orientation="horizontal"
                          className="items-start gap-4"
                          data-disabled={!browserEnabled}
                          data-invalid={!field.state.meta.isValid}
                        >
                          <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-lg border border-border/60 bg-background text-muted-foreground">
                            <IconFingerprint
                              className="size-4"
                              aria-hidden="true"
                            />
                          </span>
                          <FieldContent>
                            <div className="flex flex-wrap items-center gap-2">
                              <FieldLabel htmlFor="passkey-required">
                                დამატებითი გადამოწმება (Passkey)
                              </FieldLabel>
                              {!browserEnabled ? (
                                <Badge variant="outline">
                                  საჭიროებს ტოკენს
                                </Badge>
                              ) : null}
                            </div>
                            <FieldDescription id="passkey-required-help">
                              ყოველ შესვლასა და გასვლაზე საჭიროა ბიომეტრიით ან
                              PIN კოდით დადასტურება. ჯერ ჩართეთ ტოკენით
                              გადამოწმება. ორივე შემოწმება სავალდებულოა.
                            </FieldDescription>
                            <FieldError
                              id="passkey-required-error"
                              errors={field.state.meta.errors}
                            />
                          </FieldContent>
                          <Switch
                            id="passkey-required"
                            checked={field.state.value}
                            onCheckedChange={field.handleChange}
                            onBlur={field.handleBlur}
                            disabled={!browserEnabled}
                            aria-invalid={!field.state.meta.isValid}
                            aria-describedby="passkey-required-help passkey-required-error"
                          />
                        </Field>
                      </div>
                    )}
                  </form.Field>
                )}
              </form.Subscribe>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="border-b pb-4">
            <CardTitle className="flex items-center gap-2.5">
              <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                <IconNetwork className="size-4" aria-hidden="true" />
              </span>
              ქსელიდან წვდომა
            </CardTitle>
            <CardAction>
              <form.Subscribe
                selector={(state) => ({
                  enabled: state.values.ipRestrictionEnabled,
                  blockedCount: parseIpLines(state.values.blockedIpsText)
                    .length,
                })}
              >
                {({ enabled, blockedCount }) => (
                  <div className="flex flex-wrap items-center justify-end gap-2">
                    {currentIp ? (
                      <Badge variant="outline" className="gap-1.5 font-mono">
                        <IconWorld aria-hidden="true" />
                        თქვენი IP: {currentIp}
                      </Badge>
                    ) : null}
                    <Badge variant={enabled ? 'green' : 'secondary'}>
                      {enabled ? 'დასწრება შეზღუდულია' : 'დასწრება თავისუფალია'}
                    </Badge>
                    {blockedCount > 0 ? (
                      <Badge variant="red">{blockedCount} დაბლოკილი IP</Badge>
                    ) : null}
                  </div>
                )}
              </form.Subscribe>
            </CardAction>
          </CardHeader>

          <CardContent className="flex flex-col gap-5 pt-5">
            <div className="grid items-start gap-5 xl:grid-cols-2">
              <section
                aria-label="დასწრების ქსელის შეზღუდვა"
                className="flex h-full flex-col gap-4 rounded-xl border border-border/70 bg-muted/20 p-4 sm:p-5"
              >
                <form.Field name="ipRestrictionEnabled">
                  {(field) => (
                    <Field
                      orientation="horizontal"
                      className="items-start gap-4"
                    >
                      <FieldContent>
                        <div className="flex flex-wrap items-center gap-2">
                          <FieldLabel htmlFor="ip-required">
                            დასწრება მხოლოდ დაშვებული IP მისამართებიდან
                          </FieldLabel>
                          <Badge variant="blue">მხოლოდ დასწრება</Badge>
                        </div>
                        <FieldDescription id="ip-required-help">
                          ჩართვისას შესვლა და გასვლა მხოლოდ მითითებული
                          ქსელებიდან იქნება შესაძლებელი. აპლიკაციაში შესვლა არ
                          იბლოკება; მფლობელზე, ადმინზე და დისტანციურ დღეებზე არ
                          ვრცელდება.
                        </FieldDescription>
                      </FieldContent>
                      <Switch
                        id="ip-required"
                        checked={field.state.value}
                        onCheckedChange={field.handleChange}
                        aria-describedby="ip-required-help"
                      />
                    </Field>
                  )}
                </form.Field>

                <Separator />

                <form.Subscribe
                  selector={(state) => state.values.ipRestrictionEnabled}
                >
                  {(restrictionEnabled) => (
                    <form.Field name="allowedIpsText">
                      {(field) => {
                        const entries = parseIpLines(field.state.value)
                        const canAddCurrentIp =
                          currentIp !== null && !entries.includes(currentIp)
                        return (
                          <Field
                            className="flex-1 gap-2.5"
                            data-invalid={!field.state.meta.isValid}
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-2">
                                <FieldLabel htmlFor="allowedIpsText">
                                  დასწრებისთვის დაშვებული IP მისამართები
                                </FieldLabel>
                                <Badge
                                  variant="secondary"
                                  className="tabular-nums"
                                >
                                  {entries.length} IP
                                </Badge>
                              </div>
                              {canAddCurrentIp ? (
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="xs"
                                  depth="raised"
                                  onClick={() =>
                                    field.handleChange(
                                      appendIp(field.state.value, currentIp),
                                    )
                                  }
                                >
                                  <IconPlus
                                    data-icon="inline-start"
                                    aria-hidden="true"
                                  />
                                  მიმდინარე IP
                                </Button>
                              ) : null}
                            </div>
                            <FieldDescription id="allowedIpsText-help">
                              ზუსტი საჯარო IPv4 ან IPv6 მისამართები. გამოყავით
                              მძიმით, ინტერვალით ან ახალი ხაზით.
                            </FieldDescription>
                            <Textarea
                              id="allowedIpsText"
                              rows={4}
                              placeholder="92.51.119.134, 185.10.20.30"
                              className="min-h-28 font-mono text-sm"
                              value={field.state.value}
                              onChange={(event) =>
                                field.handleChange(event.target.value)
                              }
                              onBlur={field.handleBlur}
                              aria-invalid={!field.state.meta.isValid}
                              aria-describedby="allowedIpsText-help allowedIpsText-error"
                            />
                            <IpChips
                              entries={entries}
                              tone="allowed"
                              onRemove={(ip) =>
                                field.handleChange(
                                  removeIp(field.state.value, ip),
                                )
                              }
                            />
                            <FieldError
                              id="allowedIpsText-error"
                              errors={field.state.meta.errors}
                            />
                            {restrictionEnabled && entries.length === 0 ? (
                              <Alert variant="warning" role="note">
                                <IconAlertTriangle aria-hidden="true" />
                                <AlertDescription>
                                  დაშვებული სია ცარიელია. ქსელის შეზღუდვის
                                  ჩართვისას თანამშრომლები დასწრებას ვერ
                                  აღრიცხავენ.
                                </AlertDescription>
                              </Alert>
                            ) : null}
                          </Field>
                        )
                      }}
                    </form.Field>
                  )}
                </form.Subscribe>
              </section>

              <section
                aria-label="სრულად დაბლოკილი ქსელები"
                className="flex h-full flex-col gap-4 rounded-xl border border-destructive/20 bg-destructive/[0.025] p-4 sm:p-5 dark:bg-destructive/[0.04]"
              >
                <form.Field name="blockedIpsText">
                  {(field) => {
                    const entries = parseIpLines(field.state.value)
                    const blocksSelf =
                      currentIp !== null && entries.includes(currentIp)
                    return (
                      <Field
                        className="flex-1 gap-2.5"
                        data-invalid={!field.state.meta.isValid}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="flex size-7 shrink-0 items-center justify-center rounded-md bg-destructive/10 text-destructive">
                              <IconBan className="size-4" aria-hidden="true" />
                            </span>
                            <FieldLabel htmlFor="blockedIpsText">
                              სრულად დაბლოკილი IP მისამართები
                            </FieldLabel>
                            <Badge
                              variant={entries.length > 0 ? 'red' : 'secondary'}
                              className="tabular-nums"
                            >
                              {entries.length} IP
                            </Badge>
                          </div>
                          <Badge variant="red">სრული აპლიკაცია</Badge>
                        </div>
                        <FieldDescription id="blockedIpsText-help">
                          ამ მისამართებიდან მთელ აპლიკაციაზე წვდომა სრულად
                          იბლოკება ყველა მომხმარებლისთვის და უპირატესობა აქვს
                          დაშვებაზე. გამოყავით მძიმით ან ახალი ხაზით.
                        </FieldDescription>
                        <Textarea
                          id="blockedIpsText"
                          rows={4}
                          placeholder="198.51.100.10, 203.0.113.25"
                          className="min-h-28 font-mono text-sm"
                          value={field.state.value}
                          onChange={(event) =>
                            field.handleChange(event.target.value)
                          }
                          onBlur={field.handleBlur}
                          aria-invalid={!field.state.meta.isValid}
                          aria-describedby="blockedIpsText-help blockedIpsText-error"
                        />
                        <IpChips
                          entries={entries}
                          tone="blocked"
                          onRemove={(ip) =>
                            field.handleChange(removeIp(field.state.value, ip))
                          }
                        />
                        <FieldError
                          id="blockedIpsText-error"
                          errors={field.state.meta.errors}
                        />
                        {blocksSelf ? (
                          <Alert variant="destructive" role="note">
                            <IconAlertTriangle aria-hidden="true" />
                            <AlertDescription>
                              მიმდინარე IP მისამართის ({currentIp}) დაბლოკვა
                              დაუშვებელია.
                            </AlertDescription>
                          </Alert>
                        ) : null}
                      </Field>
                    )
                  }}
                </form.Field>
              </section>
            </div>

            <Alert variant="info" role="note">
              <IconInfoCircle aria-hidden="true" />
              <AlertDescription>
                დაბლოკილ IP მისამართს ყოველთვის აქვს უპირატესობა დაშვებაზე.
                დასწრების დაშვებული სია ზღუდავს მხოლოდ შესვლა/გასვლის აღრიცხვას,
                ხოლო დაბლოკილი სია კრძალავს მთელ აპლიკაციაზე წვდომას.
              </AlertDescription>
            </Alert>
          </CardContent>
        </Card>

        <form.Subscribe
          selector={(state) => ({
            pending: state.isSubmitting,
            dirty: state.isDirty,
          })}
        >
          {({ pending, dirty }) => (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/70 bg-card px-4 py-3.5 shadow-[0_1px_2px_rgb(0_0_0/4%)] dark:shadow-none">
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                {dirty ? (
                  <Badge variant="yellow">შეუნახავი ცვლილებები</Badge>
                ) : (
                  <>
                    <IconShieldCheck
                      className="size-4 text-muted-foreground"
                      aria-hidden="true"
                    />
                    <span>ყველა ცვლილება შენახულია</span>
                  </>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                {dirty ? (
                  <Button
                    type="button"
                    variant="outline"
                    depth="raised"
                    disabled={pending}
                    onClick={() => form.reset()}
                  >
                    გაუქმება
                  </Button>
                ) : null}
                <SecuritySubmit pending={pending}>
                  წესების შენახვა
                </SecuritySubmit>
              </div>
            </div>
          )}
        </form.Subscribe>
      </FieldGroup>
    </form>
  )
}
