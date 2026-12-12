import { describe, expect, it } from 'vitest'
import {
  announcementEdit,
  announcementFormSchema,
  announcementLookupSchema,
  announcementPublication,
  announcementSearchSchema,
  editAnnouncementSchema,
  publishAnnouncementSchema,
} from './announcements.schemas'

describe('announcement validation language', () => {
  it.each([
    [publishAnnouncementSchema, null],
    [
      publishAnnouncementSchema,
      { requestId: false, title: 1, body: null, showOnLogin: 'yes' },
    ],
    [announcementSearchSchema, null],
    [
      announcementSearchSchema,
      { page: 'invalid', q: 1, sort: 'invalid', status: 'invalid' },
    ],
    [
      publishAnnouncementSchema,
      {
        requestId: '019aac01-0000-7000-8000-000000000001',
        title: 'სათაური',
        body: 'ტექსტი',
        showOnLogin: false,
        banner: { tone: 'purple', icon: 'emoji', expiresOn: '11/12/2026' },
      },
    ],
    [announcementLookupSchema, null],
    [announcementLookupSchema, { id: 'invalid' }],
  ])('returns Georgian errors for malformed input', (schema, input) => {
    const result = schema.safeParse(input)
    expect(result.success).toBe(false)
    if (!result.success) {
      for (const issue of result.error.issues)
        expect(issue.message).toMatch(/[\u10a0-\u10ff]/)
    }
  })
})

describe('announcement banner publication', () => {
  const base = {
    requestId: '019aac01-0000-7000-8000-000000000001',
    title: 'სიახლე',
    body: 'ახალი ფუნქცია',
  }
  it('defaults to no banner and rejects a banner combined with modal delivery', () => {
    expect(
      publishAnnouncementSchema.parse({ ...base, showOnLogin: false }).banner,
    ).toBeNull()
    const result = publishAnnouncementSchema.safeParse({
      ...base,
      showOnLogin: true,
      banner: { tone: 'info', icon: null, expiresOn: null },
    })
    expect(result.success).toBe(false)
    if (!result.success)
      expect(result.error.issues[0]).toMatchObject({
        path: ['banner'],
        message: expect.stringMatching(/[\u10a0-\u10ff]/),
      })
  })
  it('sends only the selected delivery settings', () => {
    const form = announcementFormSchema.parse({
      title: base.title,
      body: base.body,
      delivery: 'banner',
      bannerTone: 'warning',
      showBannerIcon: false,
      bannerIcon: 'alert',
      bannerExpiresOn: '',
      remind: false,
    })
    expect(announcementPublication(form, base.requestId)).toEqual({
      ...base,
      showOnLogin: false,
      banner: { tone: 'warning', icon: null, expiresOn: null },
    })
    expect(
      announcementPublication(
        { ...form, delivery: 'modal', bannerExpiresOn: '2026-12-20' },
        base.requestId,
      ),
    ).toEqual({ ...base, showOnLogin: true, banner: null })
    expect(
      announcementPublication(
        {
          ...form,
          showBannerIcon: true,
          bannerExpiresOn: '2026-12-20',
        },
        base.requestId,
      ).banner,
    ).toEqual({ tone: 'warning', icon: 'alert', expiresOn: '2026-12-20' })
  })
  it('maps edits to content, banner settings and the reminder choice only', () => {
    const id = '019aac01-0000-7000-8000-000000000001'
    const form = announcementFormSchema.parse({
      title: 'ახალი სათაური',
      body: 'ახალი ტექსტი',
      delivery: 'banner',
      bannerTone: 'critical',
      showBannerIcon: true,
      bannerIcon: 'tool',
      bannerExpiresOn: '2026-12-20',
      remind: true,
    })
    const payload = announcementEdit(form, id)
    expect(payload).toEqual({
      id,
      title: 'ახალი სათაური',
      body: 'ახალი ტექსტი',
      banner: { tone: 'critical', icon: 'tool', expiresOn: '2026-12-20' },
      remind: true,
    })
    expect(editAnnouncementSchema.parse(payload)).toEqual(payload)
    expect(
      announcementEdit({ ...form, delivery: 'inbox', remind: false }, id),
    ).toMatchObject({ banner: null, remind: false })
    const missing = editAnnouncementSchema.safeParse({ ...payload, remind: 1 })
    expect(missing.success).toBe(false)
  })
})
