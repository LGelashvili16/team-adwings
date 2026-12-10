import { useState } from 'react'
import { IconArrowRight, IconCheck } from '@tabler/icons-react'
import { cn } from 'cn'
import { buttonVariants } from '#/components/ui/button'
import { DatePicker } from '#/components/common/date-picker'
import { Switch } from '#/components/ui/switch'
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
  FieldLegend,
  FieldSet,
  FieldTitle,
} from '#/components/ui/field'
import { RadioGroup, RadioGroupItem } from '#/components/ui/radio-group'
import { companyLocalDate } from '#/features/scheduling/scheduling.rules'
import {
  ANNOUNCEMENT_BANNER_ICONS,
  ANNOUNCEMENT_BANNER_TONES,
  ANNOUNCEMENT_TIMEZONE,
  BANNER_EXCERPT_LENGTH,
} from '../announcements.banner'
import type {
  AnnouncementBannerIcon,
  AnnouncementBannerTone,
} from '../announcements.banner'
import { AnnouncementBannerView } from './announcement-banner-view'
import { BANNER_ICONS, BANNER_TONES } from './announcement-banner.presentation'

export function BannerToneField({
  value,
  disabled,
  onChange,
}: {
  value: AnnouncementBannerTone
  disabled: boolean
  onChange: (value: AnnouncementBannerTone) => void
}) {
  return (
    <FieldSet>
      <FieldLegend variant="label">სტატუსი</FieldLegend>
      <RadioGroup
        value={value}
        disabled={disabled}
        onValueChange={(next) => {
          const tone = ANNOUNCEMENT_BANNER_TONES.find((item) => item === next)
          if (tone) onChange(tone)
        }}
        className="grid-cols-2"
      >
        {ANNOUNCEMENT_BANNER_TONES.map((tone) => {
          const id = `announcement-banner-tone-${tone}`
          return (
            <FieldLabel key={tone} htmlFor={id}>
              <Field orientation="horizontal" className="items-center">
                <RadioGroupItem value={tone} id={id} />
                <FieldTitle className="min-w-0">
                  <span
                    aria-hidden="true"
                    className={cn(
                      'size-2.5 shrink-0 rounded-full',
                      BANNER_TONES[tone].swatch,
                    )}
                  />
                  {BANNER_TONES[tone].label}
                </FieldTitle>
              </Field>
            </FieldLabel>
          )
        })}
      </RadioGroup>
    </FieldSet>
  )
}

export function BannerIconField({
  show,
  icon,
  disabled,
  onShowChange,
  onIconChange,
}: {
  show: boolean
  icon: AnnouncementBannerIcon
  disabled: boolean
  onShowChange: (value: boolean) => void
  onIconChange: (value: AnnouncementBannerIcon) => void
}) {
  return (
    <div className="flex flex-col gap-3">
      <Field orientation="horizontal" className="justify-between">
        <FieldLabel htmlFor="announcement-banner-show-icon">
          ხატულის ჩვენება
        </FieldLabel>
        <Switch
          id="announcement-banner-show-icon"
          disabled={disabled}
          checked={show}
          onCheckedChange={onShowChange}
        />
      </Field>
      {show ? (
        <FieldSet>
          <FieldLegend className="sr-only">ხატულა</FieldLegend>
          <RadioGroup
            value={icon}
            disabled={disabled}
            onValueChange={(next) => {
              const key = ANNOUNCEMENT_BANNER_ICONS.find(
                (item) => item === next,
              )
              if (key) onIconChange(key)
            }}
            className="grid-cols-4 gap-1.5 sm:grid-cols-8"
          >
            {ANNOUNCEMENT_BANNER_ICONS.map((key) => {
              const id = `announcement-banner-icon-${key}`
              const Icon = BANNER_ICONS[key].icon
              return (
                <label
                  key={key}
                  htmlFor={id}
                  className="flex h-11 cursor-pointer items-center justify-center rounded-lg border border-border/70 bg-background text-muted-foreground transition-colors duration-(--duration-normal) ease-out hover:bg-muted/60 hover:text-foreground has-focus-visible:border-ring has-focus-visible:ring-3 has-focus-visible:ring-ring/50 has-data-checked:border-primary/40 has-data-checked:bg-primary/8 has-data-checked:text-primary has-data-disabled:cursor-not-allowed has-data-disabled:opacity-50"
                >
                  <Icon aria-hidden="true" className="size-icon-lg" />
                  <span className="sr-only">{BANNER_ICONS[key].label}</span>
                  <RadioGroupItem value={key} id={id} className="sr-only" />
                </label>
              )
            })}
          </RadioGroup>
          <FieldDescription className="text-caption">
            არჩეული: {BANNER_ICONS[icon].label}
          </FieldDescription>
        </FieldSet>
      ) : null}
    </div>
  )
}

export function BannerExpiryField({
  value,
  disabled,
  errors,
  onChange,
  onBlur,
}: {
  value: string
  disabled: boolean
  errors: Array<{ message?: string } | undefined>
  onChange: (value: string) => void
  onBlur: () => void
}) {
  // Rendered only inside the open sheet on the client, so the current day cannot cause an SSR mismatch.
  const [today] = useState(() =>
    companyLocalDate(new Date(), ANNOUNCEMENT_TIMEZONE),
  )
  const invalid = errors.length > 0
  return (
    <Field data-invalid={invalid}>
      <FieldLabel htmlFor="announcement-banner-expiry">
        ჩვენების ბოლო დღე
      </FieldLabel>
      <DatePicker
        id="announcement-banner-expiry"
        value={value}
        today={today}
        minimum={today}
        disabled={disabled}
        invalid={invalid}
        clearLabel="ჩვენების ბოლო დღის გასუფთავება"
        onChange={onChange}
        onBlur={onBlur}
      />
      <FieldDescription className="text-caption">
        თარიღის გარეშე ბანერი წაკითხვამდე დარჩება.
      </FieldDescription>
      <FieldError id="announcement-banner-expiry-error" errors={errors} />
    </Field>
  )
}

/** Static rendering of the live banner so publishers see the exact result before publishing. */
export function BannerPreview({
  title,
  body,
  tone,
  icon,
}: {
  title: string
  body: string
  tone: AnnouncementBannerTone
  icon: AnnouncementBannerIcon | null
}) {
  return (
    <div className="flex flex-col gap-2">
      <p className="text-label">გადახედვა</p>
      <div
        aria-hidden="true"
        inert
        className="overflow-hidden rounded-xl border border-border/60 shadow-card *:border-b-0"
      >
        <AnnouncementBannerView
          id="preview"
          title={title.trim() || 'განცხადების სათაური'}
          excerpt={body.trim().slice(0, BANNER_EXCERPT_LENGTH)}
          banner={{ tone, icon, expiresOn: null }}
          controls={
            <div className="ml-auto flex items-center gap-3">
              <span className="inline-flex items-center gap-1 text-xs font-semibold">
                დაწვრილებით
                <IconArrowRight className="size-icon-sm" />
              </span>
              <span
                className={cn(
                  buttonVariants({
                    variant: 'outline',
                    size: 'sm',
                    depth: 'raised',
                  }),
                  'pointer-events-none text-foreground',
                )}
              >
                <IconCheck data-icon="inline-start" />
                გასაგებია
              </span>
            </div>
          }
        />
      </div>
    </div>
  )
}
