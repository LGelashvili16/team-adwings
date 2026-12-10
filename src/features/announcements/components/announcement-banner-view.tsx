import type { ReactNode } from 'react'
import { cn } from 'cn'
import type { AnnouncementBanner } from '../announcements.types'
import { BANNER_ICONS, BANNER_TONES } from './announcement-banner.presentation'

/**
 * Presentational banner strip shared by the live banner and the publisher's preview.
 * Layout: icon tile, title with a one-line excerpt, then the controls. Below 36rem of banner
 * width the controls move to their own full-width row, so long Georgian titles keep their width.
 */
export function AnnouncementBannerView({
  id,
  title,
  excerpt,
  banner,
  controls,
}: {
  id: string
  title: string
  excerpt: string
  banner: AnnouncementBanner
  controls: ReactNode
}) {
  const tone = BANNER_TONES[banner.tone]
  const Icon = banner.icon ? BANNER_ICONS[banner.icon].icon : null
  return (
    // Sized by its own width (not the viewport) so the sheet preview wraps exactly like a phone.
    <div className="@container">
      <div
        data-tone={banner.tone}
        className={cn(
          'grid items-center gap-x-3 gap-y-2 border-b bg-linear-to-r px-4 py-2.5 md:px-5',
          Icon
            ? 'grid-cols-[auto_minmax(0,1fr)] @xl:grid-cols-[auto_minmax(0,1fr)_auto]'
            : 'grid-cols-[minmax(0,1fr)] @xl:grid-cols-[minmax(0,1fr)_auto]',
          tone.surface,
        )}
      >
        {Icon ? (
          <span
            aria-hidden="true"
            className={cn(
              'flex size-8 shrink-0 items-center justify-center self-start rounded-lg ring-1 ring-inset @xl:self-center',
              tone.tile,
            )}
          >
            <Icon className="size-icon-md" />
          </span>
        ) : null}
        {/* Keyed by announcement so switching banners cross-fades the text instead of swapping it. */}
        <div
          key={id}
          // Critical banners interrupt assistive technology once; others are announced politely.
          role={banner.tone === 'critical' ? 'alert' : 'status'}
          className="announcement-banner-content min-w-0"
        >
          <p className="text-label font-semibold text-pretty">
            <span className="sr-only">{tone.label}: </span>
            {title}
          </p>
          {excerpt ? (
            <p className="line-clamp-2 text-xs leading-normal opacity-85 @xl:line-clamp-1">
              {excerpt}
            </p>
          ) : null}
        </div>
        <div
          className={cn(
            // Narrow banners give the controls the full width so pager and actions share one row.
            'col-span-full flex min-w-0 flex-wrap items-center justify-between gap-x-2 gap-y-1 @xl:col-span-1 @xl:justify-end',
            Icon ? '@xl:col-start-3' : '@xl:col-start-2',
          )}
        >
          {controls}
        </div>
      </div>
    </div>
  )
}
