import { IconExternalLink } from '@tabler/icons-react'

const manualPhotos = [
  { file: 'tk905-manual-1', pages: 'გვერდები 1-6' },
  { file: 'tk905-manual-2', pages: 'გვერდები 7-12' },
] as const

/**
 * Photos of the printed TK905 manual. The sheet loads small thumbnails; the
 * full-size photo opens in a new tab, where the browser's own zoom makes the
 * small print readable on a phone.
 */
export function GpsSetupManual() {
  return (
    <section
      aria-labelledby="gps-setup-manual-title"
      className="flex flex-col gap-3 border-t border-border/60 pt-5"
    >
      <div className="flex flex-col gap-1">
        <h3 id="gps-setup-manual-title" className="text-label">
          ქარხნული ინსტრუქცია
        </h3>
        <p className="text-caption">
          ინგლისურ ენაზე. დააჭირეთ ფოტოს სრული ზომით გასახსნელად.
        </p>
      </div>
      <ul className="grid grid-cols-2 gap-3">
        {manualPhotos.map(({ file, pages }) => (
          <li key={file}>
            <a
              href={`/gps/${file}.webp`}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`ქარხნული ინსტრუქცია, ${pages}: გახსნა ახალ ჩანართში`}
              className="group flex flex-col overflow-hidden rounded-xl border border-border/60 bg-muted/40 transition-colors outline-none hover:border-border hover:bg-muted focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              <img
                src={`/gps/${file}-thumbnail.webp`}
                alt=""
                width={640}
                height={480}
                loading="lazy"
                decoding="async"
                className="aspect-4/3 w-full object-cover"
              />
              <span className="flex items-center justify-between gap-2 px-3 py-2 text-caption group-hover:text-foreground">
                {pages}
                <IconExternalLink
                  className="size-4 shrink-0"
                  aria-hidden="true"
                />
              </span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  )
}
