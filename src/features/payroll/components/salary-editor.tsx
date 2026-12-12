import { useRef, useState } from 'react'
import { useForm } from '@tanstack/react-form'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import {
  IconDeviceFloppy,
  IconX,
  IconAlertTriangle,
  IconAlertCircle,
  IconHistory,
  IconUsers,
  IconWallet,
} from '@tabler/icons-react'
import { toast } from 'sonner'
import { DatePicker } from '#/components/common/date-picker'
import { Avatar, AvatarFallback } from '#/components/ui/avatar'
import { Badge } from '#/components/ui/badge'
import { Button } from '#/components/ui/button'
import { Card, CardHeader, CardTitle, CardContent } from '#/components/ui/card'
import {
  Field,
  FieldLabel,
  FieldError,
  FieldGroup,
} from '#/components/ui/field'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
} from '#/components/ui/input-group'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#/components/ui/select'
import {
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetFooter,
} from '#/components/ui/sheet'
import { DraftSheet } from '#/components/common/draft-sheet'
import { Alert, AlertDescription } from '#/components/ui/alert'
import { Spinner } from '#/components/ui/spinner'
import { accountInitials } from '#/features/access/access.presentation'
import { followingDate } from '#/features/scheduling/scheduling.rules'
import { formatGeorgianDate } from '#/lib/date-format'
import {
  salaryAmountInput,
  salaryFormSchema,
  salaryKindSchema,
  salaryToMinor,
} from '../salary.schemas'
import { salaryKindLabels } from '../salary.presentation'
import { setSalaryTerms } from '../salary.functions'
import { attendancePayrollKey } from '../attendance-payroll.queries'
import { salaryKey } from '../salary.queries'
import { monthlyKey } from '../monthly.queries'
import { restDayPolicyKey } from '../rest-day-policy.queries'
import type { SalaryEmployee } from '../salary.types'

export function SalaryEditor({
  actorId,
  targets,
  today,
  open,
  onClose,
}: {
  actorId: string
  targets: SalaryEmployee[]
  today: string
  open: boolean
  onClose: () => void
}) {
  const client = useQueryClient()
  const popupRef = useRef<HTMLDivElement>(null)
  const [error, setError] = useState('')
  const latestPaidThroughDate = targets.reduce<string | null>(
    (latest, target) => {
      const date = target.paidThroughDate
      if (!date) return latest
      return !latest || date > latest ? date : latest
    },
    null,
  )
  const earliestAllowedDate = latestPaidThroughDate
    ? followingDate(latestPaidThroughDate)
    : undefined
  const lockedTargetNames = latestPaidThroughDate
    ? targets
        .filter((target) => target.paidThroughDate === latestPaidThroughDate)
        .map((target) => target.name)
    : []
  const [initial] = useState(() => {
    const existing =
      targets.length === 1 ? (targets[0].current ?? targets[0].next) : null
    // A first salary starts with the employment by default, so adding it after the employee
    // started does not leave the first days unpaid. Later changes default to today.
    const employmentStart =
      targets.length === 1 && !existing ? targets[0].employmentStartDate : null
    const preferred =
      employmentStart && employmentStart < today ? employmentStart : today
    return {
      kind: existing?.kind ?? ('monthly' as const),
      amount:
        existing?.amountBasis === 'net'
          ? salaryAmountInput(existing.amountMinor)
          : '',
      effectiveFrom:
        earliestAllowedDate && preferred < earliestAllowedDate
          ? earliestAllowedDate
          : preferred,
    }
  })
  const mutation = useMutation({
    mutationFn: (input: Parameters<typeof setSalaryTerms>[0]) =>
      setSalaryTerms(input),
    retry: false,
  })
  const form = useForm({
    defaultValues: initial,
    validators: { onSubmit: salaryFormSchema },
    onSubmitInvalid: () =>
      requestAnimationFrame(() =>
        document
          .querySelector<HTMLElement>('#salary-form [aria-invalid="true"]')
          ?.focus(),
      ),
    onSubmit: async ({ value }) => {
      setError('')
      try {
        const parsed = salaryFormSchema.parse(value)
        if (
          latestPaidThroughDate &&
          earliestAllowedDate &&
          parsed.effectiveFrom <= latestPaidThroughDate
        ) {
          const message = `ამოქმედების თარიღი უკვე გაცემულ პერიოდს ეხება (${formatGeorgianDate(latestPaidThroughDate)}-ის ჩათვლით). აირჩიეთ ${formatGeorgianDate(earliestAllowedDate)} ან უფრო გვიანი თარიღი.`
          setError(message)
          return
        }
        const result = await mutation.mutateAsync({
          data: {
            targets: targets.map((item) => ({
              userId: item.userId,
              expectedVersion: item.version,
            })),
            effectiveFrom: parsed.effectiveFrom,
            kind: parsed.kind,
            amountMinor: salaryToMinor(parsed.amount),
            currency: 'GEL',
          },
        })
        if (!result.ok) {
          setError(result.message)
          toast.error(result.message)
          return
        }
        toast.success(
          targets.length === 1
            ? 'ხელფასი შენახულია.'
            : `${result.value.saved} თანამშრომლის ხელფასი შენახულია.`,
        )
        void client.invalidateQueries({ queryKey: salaryKey(actorId) })
        // The monthly form snapshots its source when opened.
        client.removeQueries({
          queryKey: [...monthlyKey(actorId), 'employee'],
          type: 'inactive',
          predicate: ({ queryKey }) =>
            targets.some(({ userId }) => userId === queryKey[4]),
        })
        void client.invalidateQueries({ queryKey: monthlyKey(actorId) })
        void client.invalidateQueries({
          queryKey: attendancePayrollKey(actorId),
        })
        void client.invalidateQueries({ queryKey: restDayPolicyKey(actorId) })
        onClose()
      } catch {
        const message =
          'ხელფასი ვერ შეინახა. გადაამოწმეთ წვდომა და სცადეთ ხელახლა.'
        setError(message)
        toast.error(message)
      }
    },
  })
  return (
    <form.Subscribe selector={(state) => state.isSubmitting}>
      {(pending) => (
        <DraftSheet
          open={open}
          onOpenChange={(next) => {
            if (!next && !pending) onClose()
          }}
        >
          <SheetContent
            ref={popupRef}
            initialFocus={popupRef}
            className="gap-0 data-[side=right]:w-full data-[side=right]:sm:max-w-xl"
            showCloseButton={false}
          >
            <SheetHeader className="relative shrink-0 border-b border-border/60 p-4 pr-14 sm:px-6 sm:py-4 sm:pr-16">
              <SheetTitle className="text-section-title flex min-w-0 items-center gap-3">
                <span className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary md:size-9">
                  <IconWallet className="size-icon-lg" aria-hidden="true" />
                </span>
                ხელფასის განსაზღვრა
              </SheetTitle>
              <SheetDescription className="sr-only">
                ახალი შეთანხმება {targets.length} თანამშრომლისთვის
              </SheetDescription>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="დახურვა"
                className="absolute top-1/2 right-3 -translate-y-1/2 sm:right-4"
                type="button"
                disabled={pending}
                onClick={onClose}
              >
                <IconX aria-hidden="true" />
              </Button>
            </SheetHeader>
            <form
              id="salary-form"
              className="flex min-h-0 flex-1 flex-col"
              noValidate
              onSubmit={(event) => {
                event.preventDefault()
                void form.handleSubmit()
              }}
            >
              <fieldset
                disabled={pending}
                className="flex min-h-0 flex-1 flex-col"
              >
                <div className="app-scrollbar flex min-h-0 flex-1 flex-col gap-group-gap overflow-y-auto overscroll-contain p-4 sm:p-6">
                  <Card className="shrink-0 gap-0 rounded-2xl bg-muted/25 py-3.5 shadow-card">
                    {targets.length > 1 ? (
                      <CardHeader className="pb-3">
                        <CardTitle className="text-card-title flex items-center gap-2">
                          <IconUsers
                            className="size-icon-md text-muted-foreground"
                            aria-hidden="true"
                          />
                          თანამშრომლები
                          <Badge variant="secondary" className="tabular-nums">
                            {targets.length}
                          </Badge>
                        </CardTitle>
                      </CardHeader>
                    ) : null}
                    <CardContent>
                      <ul
                        aria-label="თანამშრომლები"
                        className="flex max-h-40 flex-col gap-3 overflow-y-auto overscroll-contain text-sm"
                      >
                        {targets.map((target) => (
                          <li
                            key={target.userId}
                            className="flex min-w-0 items-center gap-3"
                          >
                            <Avatar
                              aria-hidden="true"
                              className="size-9 shrink-0 ring-1 ring-border"
                            >
                              <AvatarFallback className="bg-primary/10 text-xs font-semibold text-primary">
                                {accountInitials(target.name)}
                              </AvatarFallback>
                            </Avatar>
                            <div className="min-w-0 wrap-anywhere">
                              <p className="font-medium">{target.name}</p>
                              {target.jobTitle ? (
                                <p className="text-caption">
                                  {target.jobTitle}
                                </p>
                              ) : null}
                            </div>
                          </li>
                        ))}
                      </ul>
                    </CardContent>
                  </Card>
                  {targets.some((target) => target.next) ? (
                    <Alert variant="warning" role="status">
                      <IconAlertTriangle aria-hidden="true" />
                      <AlertDescription>
                        არსებული მომავალი ცვლილებები შენარჩუნდება. იმავე თარიღზე
                        ახალი ვერსია წინა შეთანხმებას ჩაანაცვლებს.
                      </AlertDescription>
                    </Alert>
                  ) : null}
                  <Card className="shrink-0 gap-0 overflow-hidden rounded-2xl py-0 shadow-card">
                    <CardHeader className="border-b border-border/60 bg-muted/20 px-4 py-3 md:px-5">
                      <CardTitle className="text-card-title">
                        ანაზღაურების პირობები
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="p-4 md:p-5">
                      <FieldGroup className="grid gap-4 sm:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
                        <form.Field name="kind">
                          {(field) => (
                            <Field>
                              <FieldLabel htmlFor="salary-kind">
                                ხელფასის ტიპი <span aria-hidden="true">*</span>
                              </FieldLabel>
                              <Select
                                value={field.state.value}
                                onValueChange={(value) => {
                                  const parsed =
                                    salaryKindSchema.safeParse(value)
                                  if (parsed.success)
                                    field.handleChange(parsed.data)
                                }}
                              >
                                <SelectTrigger
                                  id="salary-kind"
                                  aria-description="სავალდებულო ველი"
                                  className="w-full"
                                >
                                  <SelectValue>
                                    {salaryKindLabels[field.state.value]}
                                  </SelectValue>
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectGroup>
                                    {salaryKindSchema.options.map((value) => (
                                      <SelectItem key={value} value={value}>
                                        {salaryKindLabels[value]}
                                      </SelectItem>
                                    ))}
                                  </SelectGroup>
                                </SelectContent>
                              </Select>
                            </Field>
                          )}
                        </form.Field>
                        <form.Field name="amount">
                          {(field) => {
                            const invalid =
                              field.state.meta.isTouched &&
                              !field.state.meta.isValid
                            return (
                              <Field data-invalid={invalid}>
                                <FieldLabel htmlFor="salary-amount">
                                  გასაცემი თანხა ლარში{' '}
                                  <span aria-hidden="true">*</span>
                                </FieldLabel>
                                <InputGroup>
                                  <InputGroupInput
                                    id="salary-amount"
                                    name={field.name}
                                    required
                                    inputMode="decimal"
                                    maxLength={10}
                                    autoComplete="off"
                                    value={field.state.value}
                                    className="min-w-0 font-medium tabular-nums"
                                    onChange={(event) =>
                                      field.handleChange(event.target.value)
                                    }
                                    onBlur={field.handleBlur}
                                    aria-invalid={invalid}
                                    aria-describedby={
                                      invalid
                                        ? 'salary-amount-error'
                                        : undefined
                                    }
                                  />
                                  <InputGroupAddon
                                    align="inline-end"
                                    aria-hidden="true"
                                  >
                                    <InputGroupText className="font-medium">
                                      ₾
                                    </InputGroupText>
                                  </InputGroupAddon>
                                </InputGroup>
                                <FieldError
                                  id="salary-amount-error"
                                  errors={
                                    invalid ? field.state.meta.errors : []
                                  }
                                />
                              </Field>
                            )
                          }}
                        </form.Field>
                        <form.Field name="effectiveFrom">
                          {(field) => {
                            const invalid =
                              field.state.meta.isTouched &&
                              !field.state.meta.isValid
                            return (
                              <Field
                                className="sm:col-span-2"
                                data-invalid={invalid}
                              >
                                <FieldLabel htmlFor="salary-date">
                                  ამოქმედების თარიღი{' '}
                                  <span aria-hidden="true">*</span>
                                </FieldLabel>
                                <DatePicker
                                  id="salary-date"
                                  value={field.state.value}
                                  today={today}
                                  minimum={earliestAllowedDate}
                                  required
                                  invalid={invalid}
                                  onChange={field.handleChange}
                                  onBlur={field.handleBlur}
                                />
                                {latestPaidThroughDate &&
                                earliestAllowedDate ? (
                                  <Alert variant="warning" role="status">
                                    <IconAlertTriangle aria-hidden="true" />
                                    <AlertDescription>
                                      {targets.length > 1 &&
                                      lockedTargetNames.length > 0
                                        ? `უკვე გაცემული პერიოდის გამო (${lockedTargetNames.slice(0, 2).join(', ')}${lockedTargetNames.length > 2 ? ` +${lockedTargetNames.length - 2}` : ''}, ${formatGeorgianDate(latestPaidThroughDate)}-ის ჩათვლით) ცვლილება ამოქმედდება ${formatGeorgianDate(earliestAllowedDate)}-დან ან უფრო გვიანი თარიღიდან.`
                                        : `ხელფასი უკვე გაცემულია ${formatGeorgianDate(latestPaidThroughDate)}-ის ჩათვლით. ცვლილება ამოქმედდება ${formatGeorgianDate(earliestAllowedDate)}-დან ან უფრო გვიანი თარიღიდან.`}
                                    </AlertDescription>
                                  </Alert>
                                ) : null}
                                <FieldError
                                  id="salary-date-error"
                                  errors={
                                    invalid ? field.state.meta.errors : []
                                  }
                                />
                              </Field>
                            )
                          }}
                        </form.Field>
                      </FieldGroup>
                    </CardContent>
                  </Card>
                  <Alert variant="info" role="status">
                    <IconHistory aria-hidden="true" />
                    <AlertDescription>
                      შეთანხმება ინახება ისტორიაში. დარიცხვა და გადახდა ცალკე
                      ხდება.
                    </AlertDescription>
                  </Alert>
                  {error ? (
                    <Alert variant="destructive">
                      <IconAlertCircle aria-hidden="true" />
                      <AlertDescription>{error}</AlertDescription>
                    </Alert>
                  ) : null}
                </div>
                <SheetFooter className="shrink-0 flex-row gap-2 border-t bg-card p-4 sm:justify-end sm:px-6">
                  <Button
                    type="button"
                    variant="outline"
                    depth="raised"
                    className="flex-1 sm:flex-none"
                    disabled={pending}
                    onClick={onClose}
                  >
                    გაუქმება
                  </Button>
                  <Button
                    type="submit"
                    depth="raised"
                    className="flex-1 sm:min-w-28 sm:flex-none"
                    disabled={pending}
                    aria-busy={pending}
                  >
                    <span className="flex size-4 items-center justify-center">
                      {pending ? (
                        <Spinner aria-hidden="true" />
                      ) : (
                        <IconDeviceFloppy aria-hidden="true" />
                      )}
                    </span>
                    შენახვა
                  </Button>
                </SheetFooter>
              </fieldset>
            </form>
          </SheetContent>
        </DraftSheet>
      )}
    </form.Subscribe>
  )
}
