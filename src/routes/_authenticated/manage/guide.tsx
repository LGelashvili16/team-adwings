import { createFileRoute } from '@tanstack/react-router'
import { GuidePage } from '#/features/guide/pages/guide-page'
import { guideContent } from '#/features/guide/guide.content'
import { guideSearchSchema } from '#/features/guide/guide.schemas'
import { pageHead } from '#/lib/page-head'
import { requirePagePermission } from '#/lib/auth/auth.functions'

export const Route = createFileRoute('/_authenticated/manage/guide')({
  validateSearch: guideSearchSchema,
  beforeLoad: () =>
    requirePagePermission({ data: { permission: 'guide.read' } }),
  head: () => pageHead(guideContent.title, guideContent.description),
  component: GuidePage,
})
