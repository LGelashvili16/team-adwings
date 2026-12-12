import { z } from 'zod'
import {
  ANNOUNCEMENT_BANNER_ICONS,
  ANNOUNCEMENT_BANNER_TONES,
} from './announcements.banner'

export const announcementIdSchema = z.uuid(
  'განცხადების იდენტიფიკატორი არასწორია.',
)
export const announcementSearchSchema = z.object(
  {
    page: z.coerce
      .number({ error: 'გვერდი არასწორია.' })
      .int('გვერდი არასწორია.')
      .min(1, 'გვერდი არასწორია.')
      .max(10000, 'გვერდი არასწორია.')
      .default(1),
    q: z
      .string({ error: 'საძიებო ტექსტი არასწორია.' })
      .trim()
      .max(100, 'საძიებო ტექსტი ძალიან გრძელია.')
      .default(''),
    sort: z
      .enum(['newest', 'oldest'], { error: 'დალაგება არასწორია.' })
      .default('newest'),
    status: z
      .enum(['all', 'unread', 'read'], { error: 'სტატუსი არასწორია.' })
      .default('all'),
    announcementId: announcementIdSchema.optional(),
  },
  { error: 'ძიების მონაცემები არასწორია.' },
)
export const announcementBannerToneSchema = z.enum(ANNOUNCEMENT_BANNER_TONES, {
  error: 'აირჩიეთ ბანერის სტატუსი.',
})
export const announcementBannerIconSchema = z.enum(ANNOUNCEMENT_BANNER_ICONS, {
  error: 'აირჩიეთ ხატულა.',
})
const announcementTitleSchema = z
  .string({ error: 'მიუთითეთ სათაური.' })
  .trim()
  .min(1, 'მიუთითეთ სათაური.')
  .max(160, 'სათაური მაქსიმუმ 160 სიმბოლოს უნდა შეიცავდეს.')
const announcementBodySchema = z
  .string({ error: 'მიუთითეთ განცხადების ტექსტი.' })
  .trim()
  .min(1, 'მიუთითეთ განცხადების ტექსტი.')
  .max(10000, 'ტექსტი მაქსიმუმ 10000 სიმბოლოს უნდა შეიცავდეს.')
const bannerExpiresOnSchema = z.iso.date({
  error: 'ჩვენების ბოლო დღე არასწორია.',
})
/** Banner presentation; the server additionally rejects an expiry day already in the past. */
export const announcementBannerSchema = z.object(
  {
    tone: announcementBannerToneSchema,
    icon: announcementBannerIconSchema.nullable(),
    expiresOn: bannerExpiresOnSchema.nullable(),
  },
  { error: 'ბანერის მონაცემები არასწორია.' },
)
export const publishAnnouncementSchema = z
  .object(
    {
      requestId: z.uuid('მოთხოვნის იდენტიფიკატორი არასწორია.'),
      title: announcementTitleSchema,
      body: announcementBodySchema,
      showOnLogin: z.boolean({ error: 'აირჩიეთ ჩვენების წესი.' }),
      banner: announcementBannerSchema.nullable().default(null),
    },
    { error: 'განცხადების მონაცემები არასწორია.' },
  )
  .refine((value) => !(value.showOnLogin && value.banner), {
    path: ['banner'],
    message: 'ბანერი ფანჯარაში ჩვენებასთან ერთად ვერ შეირჩევა.',
  })
/**
 * Edits replace the content and banner settings, never the delivery type. `remind` also shows a
 * login modal or unexpired banner again to every recipient in the same step.
 */
export const editAnnouncementSchema = z.object(
  {
    id: announcementIdSchema,
    title: announcementTitleSchema,
    body: announcementBodySchema,
    banner: announcementBannerSchema.nullable().default(null),
    remind: z.boolean({ error: 'ხელახლა ჩვენების პარამეტრი არასწორია.' }),
  },
  { error: 'განცხადების მონაცემები არასწორია.' },
)
export const ANNOUNCEMENT_DELIVERIES = ['modal', 'banner', 'inbox'] as const
export type AnnouncementDelivery = (typeof ANNOUNCEMENT_DELIVERIES)[number]
/**
 * Publishing form state. Banner fields keep their values while another delivery is selected,
 * so switching back does not lose choices; only the selected delivery is sent.
 */
export const announcementFormSchema = z.object({
  title: announcementTitleSchema,
  body: announcementBodySchema,
  delivery: z.enum(ANNOUNCEMENT_DELIVERIES, {
    error: 'აირჩიეთ ჩვენების წესი.',
  }),
  bannerTone: announcementBannerToneSchema,
  showBannerIcon: z.boolean({ error: 'ხატულის პარამეტრი არასწორია.' }),
  bannerIcon: announcementBannerIconSchema,
  bannerExpiresOn: z.union([z.literal(''), bannerExpiresOnSchema], {
    error: 'ჩვენების ბოლო დღე არასწორია.',
  }),
  /** Editing only: show the edited modal or banner again to everyone. Ignored when publishing. */
  remind: z.boolean({ error: 'ხელახლა ჩვენების პარამეტრი არასწორია.' }),
})
export type AnnouncementForm = z.input<typeof announcementFormSchema>
export function announcementPublication(
  value: z.output<typeof announcementFormSchema>,
  requestId: string,
): z.input<typeof publishAnnouncementSchema> {
  return {
    requestId,
    title: value.title,
    body: value.body,
    showOnLogin: value.delivery === 'modal',
    banner:
      value.delivery === 'banner'
        ? {
            tone: value.bannerTone,
            icon: value.showBannerIcon ? value.bannerIcon : null,
            expiresOn: value.bannerExpiresOn || null,
          }
        : null,
  }
}
/** Maps edit form values to the edit payload; the stored delivery type decides the banner part. */
export function announcementEdit(
  value: z.output<typeof announcementFormSchema>,
  id: string,
): z.input<typeof editAnnouncementSchema> {
  const { banner, title, body } = announcementPublication(value, '')
  return { id, title, body, banner, remind: value.remind }
}
export const announcementFilterSchema = z.object({
  q: announcementSearchSchema.shape.q.removeDefault(),
})
export const announcementLookupSchema = z.object(
  { id: announcementIdSchema },
  { error: 'განცხადების მონაცემები არასწორია.' },
)
export const acknowledgeAnnouncementSchema = announcementLookupSchema.extend({
  action: z.enum(['dismiss', 'read'], { error: 'მოქმედება არასწორია.' }),
})
export const deleteAnnouncementSchema = announcementLookupSchema
export const remindAnnouncementSchema = announcementLookupSchema
export type AnnouncementSearch = z.infer<typeof announcementSearchSchema>
