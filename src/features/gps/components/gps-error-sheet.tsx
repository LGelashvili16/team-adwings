import { useRef } from 'react'
import { IconAlertCircle } from '@tabler/icons-react'
import { Button } from '#/components/ui/button'
import { Card, CardContent } from '#/components/ui/card'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '#/components/ui/sheet'
import { formatGeorgianDateTime } from '#/lib/date-format'
import { gpsTimeZone } from '../gps.schemas'

const descriptions = new Map([
  ['invalid_checksum', 'პაკეტის საკონტროლო ჯამი არ ემთხვევა.'],
  ['invalid_extension', 'პაკეტის დამატებითი მონაცემები არასრულია.'],
  ['invalid_heartbeat', 'საკონტროლო სიგნალის ფორმატი არასწორია.'],
  [
    'invalid_body_length',
    'პაკეტის მონაცემების სიგრძე არ ემთხვევა სათაურში მითითებულ მნიშვნელობას.',
  ],
])

export function GpsErrorSheet({
  deviceName,
  error,
}: {
  deviceName: string
  error: { receivedAt: Date; errorCode: string | null }
}) {
  const popupRef = useRef<HTMLDivElement>(null)
  return (
    <Sheet>
      <SheetTrigger
        render={<Button variant="outline" depth="raised" size="sm" />}
      >
        <IconAlertCircle aria-hidden="true" className="text-destructive" />
        შეცდომის ნახვა
      </SheetTrigger>
      <SheetContent
        ref={popupRef}
        initialFocus={popupRef}
        className="gap-0 data-[side=right]:w-full data-[side=right]:sm:max-w-md"
      >
        <SheetHeader className="shrink-0 border-b border-border/60 px-5 py-4 pr-14">
          <SheetTitle className="flex items-center gap-2.5 text-card-title">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-xl border border-destructive/30 bg-destructive/10 text-destructive">
              <IconAlertCircle className="size-4" aria-hidden="true" />
            </span>
            ბოლო დეკოდირების შეცდომა
          </SheetTitle>
          <SheetDescription className="wrap-anywhere">
            {deviceName}
          </SheetDescription>
        </SheetHeader>
        <div className="p-5">
          <Card className="rounded-2xl shadow-card">
            <CardContent className="p-4 sm:p-5">
              <p className="text-sm font-medium">
                {descriptions.get(error.errorCode ?? '') ??
                  'პაკეტის დამუშავება ვერ მოხერხდა.'}
              </p>
              <time
                className="mt-2 block text-caption tabular-nums"
                dateTime={error.receivedAt.toISOString()}
              >
                {formatGeorgianDateTime(
                  error.receivedAt.toISOString(),
                  gpsTimeZone,
                  true,
                )}
              </time>
            </CardContent>
          </Card>
        </div>
      </SheetContent>
    </Sheet>
  )
}
