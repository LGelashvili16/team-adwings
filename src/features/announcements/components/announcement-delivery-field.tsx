import { IconAppWindow, IconBell, IconLayoutNavbar } from '@tabler/icons-react'
import type { Icon } from '@tabler/icons-react'
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldLabel,
  FieldLegend,
  FieldSet,
  FieldTitle,
} from '#/components/ui/field'
import { RadioGroup, RadioGroupItem } from '#/components/ui/radio-group'
import type { AnnouncementDelivery } from '../announcements.schemas'

const DELIVERY_OPTIONS: Array<{
  value: AnnouncementDelivery
  label: string
  description: string
  icon: Icon
}> = [
  {
    value: 'modal',
    label: 'ფანჯარა',
    description: 'მაშინვე ან შესვლისას, წაკითხვამდე.',
    icon: IconAppWindow,
  },
  {
    value: 'banner',
    label: 'ბანერი',
    description: 'გვერდის თავში, წაკითხვამდე.',
    icon: IconLayoutNavbar,
  },
  {
    value: 'inbox',
    label: 'შეტყობინება',
    description: 'მხოლოდ ზარის მენიუში.',
    icon: IconBell,
  },
]

const DELIVERY_DETAILS: Record<AnnouncementDelivery, string> = {
  modal:
    'სისტემაში მყოფი თანამშრომელი ფანჯარას მაშინვე ნახავს, დანარჩენები შესვლის შემდეგ. დახურული განცხადება შემდეგი შესვლისას კვლავ გამოჩნდება, სანამ წაკითხულად არ მოინიშნება.',
  banner:
    'ბანერი ყველა გვერდის თავში დარჩება, სანამ თანამშრომელი გასაგებია ღილაკით წაკითხულად არ მონიშნავს ან ჩვენების ბოლო დღე არ გავა.',
  inbox:
    'თანამშრომლები განცხადების შესახებ შეტყობინებას ზარის მენიუში მიიღებენ.',
}

/** Three mutually exclusive delivery modes presented as choice cards. */
export function AnnouncementDeliveryField({
  value,
  disabled,
  locked = false,
  onChange,
}: {
  value: AnnouncementDelivery
  disabled: boolean
  /** Editing: the published delivery type is shown but cannot change. */
  locked?: boolean
  onChange: (value: AnnouncementDelivery) => void
}) {
  return (
    <FieldSet>
      <FieldLegend variant="label">ჩვენების წესი</FieldLegend>
      <RadioGroup
        value={value}
        disabled={disabled || locked}
        aria-describedby="announcement-delivery-help"
        onValueChange={(next) => {
          const option = DELIVERY_OPTIONS.find((item) => item.value === next)
          if (option) onChange(option.value)
        }}
        className="grid-cols-1 sm:grid-cols-3"
      >
        {DELIVERY_OPTIONS.map((option) => {
          const id = `announcement-delivery-${option.value}`
          return (
            <FieldLabel key={option.value} htmlFor={id} className="group/card">
              <Field orientation="horizontal" className="h-full">
                <FieldContent className="gap-1.5">
                  <span
                    aria-hidden="true"
                    className="flex size-8 items-center justify-center rounded-lg border border-border/60 bg-background text-muted-foreground transition-colors duration-(--duration-normal) group-has-data-checked/card:border-primary/30 group-has-data-checked/card:text-primary"
                  >
                    <option.icon className="size-icon-md" />
                  </span>
                  <FieldTitle>{option.label}</FieldTitle>
                  <FieldDescription className="text-xs">
                    {option.description}
                  </FieldDescription>
                </FieldContent>
                <RadioGroupItem value={option.value} id={id} />
              </Field>
            </FieldLabel>
          )
        })}
      </RadioGroup>
      <FieldDescription
        id="announcement-delivery-help"
        className="text-caption leading-relaxed"
      >
        {locked
          ? 'გამოქვეყნების შემდეგ ჩვენების წესი არ იცვლება. სხვა წესისთვის წაშალეთ და ხელახლა გამოაქვეყნეთ.'
          : DELIVERY_DETAILS[value]}
      </FieldDescription>
    </FieldSet>
  )
}
