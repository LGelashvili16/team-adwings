import { differenceInCalendarDays, format } from 'date-fns'
import { ka } from 'date-fns/locale'
import { AnimatePresence, motion } from 'motion/react'
import { TZDate } from 'react-day-picker'
import { IconCalendar } from '@tabler/icons-react'
import { Calendar } from '#/components/ui/calendar'
import { Card, CardContent, CardHeader, CardTitle } from '#/components/ui/card'

const shortWeekdays = ['კვ', 'ორ', 'სა', 'ოთ', 'ხუ', 'პა', 'შა'] as const

const localized = (value: Date, pattern: string) =>
  format(value, pattern, { locale: ka })

/**
 * Tear-off calendar layout inspired by the 21st.dev Tear-Off Calendar: a paper
 * sheet for today beside a quiet month grid, composed with the shared Calendar.
 */
export function TodayCalendarWidget({
  date,
  timezone,
}: {
  date: string
  timezone: string
}) {
  const [year, month, day] = date.split('-').map(Number)
  // Use the server's company-local calendar date for both SSR and hydration, even near midnight.
  const today = new TZDate(year, month - 1, day, 12, 0, 0, timezone)
  return (
    <Card size="sm" className="@container h-full gap-control-gap rounded-2xl">
      <CardHeader>
        <CardTitle className="text-card-title flex items-center gap-control-gap">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-accent text-primary md:size-9 md:rounded-xl">
            <IconCalendar
              className="size-icon-md md:size-icon-lg"
              aria-hidden="true"
            />
          </span>
          დღევანდელი თარიღი
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col items-center justify-center gap-3 @min-[22rem]:flex-row @min-[22rem]:gap-5 @min-[28rem]:gap-6 @min-[34rem]:gap-10">
        <TearOffSheet date={date} today={today} />
        <MonthGrid today={today} timezone={timezone} />
      </CardContent>
    </Card>
  )
}

function TearOffSheet({ date, today }: { date: string; today: Date }) {
  return (
    <div className="relative w-full max-w-64 shrink-0 pb-2 @min-[22rem]:w-28 @min-[28rem]:w-32 @min-[34rem]:w-36">
      {/* Static neutral pages under the current sheet make the tile read as a calendar pad. */}
      <span
        aria-hidden="true"
        className="absolute inset-x-3 bottom-0 h-8 rounded-b-xl bg-foreground/8"
      />
      <span
        aria-hidden="true"
        className="absolute inset-x-1.5 bottom-1 h-8 rounded-b-xl bg-foreground/15"
      />
      <div className="relative grid">
        {/* initial={false} keeps SSR output visible; only a later date change tears the old sheet away. */}
        {/* A paper-white sheet in light mode; dark mode uses a raised neutral surface so the page does not become the brightest element on the dark dashboard. */}
        <AnimatePresence initial={false}>
          <motion.time
            key={date}
            dateTime={date}
            aria-label={localized(today, 'EEEE, d MMMM yyyy')}
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0, rotate: 0 }}
            exit={{ opacity: 0, y: 24, rotate: -8 }}
            transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
            style={{ transformOrigin: 'top left' }}
            className="col-start-1 row-start-1 flex flex-col overflow-hidden rounded-xl bg-card shadow-card ring-1 ring-border dark:bg-secondary"
          >
            {/* Binding strip with punch holes and a perforation line, like the top of a paper pad. */}
            <span
              aria-hidden="true"
              className="flex justify-center gap-8 border-b border-dashed border-border bg-muted/70 py-1 @min-[22rem]:py-1.5"
            >
              <span className="size-1.5 rounded-full bg-foreground/25" />
              <span className="size-1.5 rounded-full bg-foreground/25" />
            </span>
            {/* Narrow cards show a short horizontal sheet that keeps the dashboard row low; wider cards stand it upright beside the month. */}
            <span className="flex items-center justify-center gap-3 px-3 py-1.5 @min-[22rem]:flex-col @min-[22rem]:gap-1 @min-[22rem]:pt-3 @min-[22rem]:pb-3">
              {/* The date carries the personal accent; the weekday stays quiet so the number leads. */}
              <span className="text-4xl leading-none font-semibold tracking-tighter text-primary tabular-nums @min-[22rem]:text-6xl">
                {localized(today, 'd')}
              </span>
              <span className="text-sm font-medium text-muted-foreground">
                {localized(today, 'EEEE')}
              </span>
            </span>
          </motion.time>
        </AnimatePresence>
      </div>
    </div>
  )
}

function MonthGrid({ today, timezone }: { today: Date; timezone: string }) {
  const isWeekend = (value: Date) =>
    value.getDay() === 0 || value.getDay() === 6
  return (
    <div className="flex w-full max-w-80 shrink-0 flex-col gap-2 @min-[22rem]:w-auto">
      <div className="flex items-baseline justify-between gap-3 px-1">
        <span className="text-label">{localized(today, 'LLLL')}</span>
        <span className="text-caption tabular-nums">
          {localized(today, 'yyyy')}
        </span>
      </div>
      <Calendar
        locale={ka}
        timeZone={timezone}
        noonSafe
        month={today}
        today={today}
        weekStartsOn={1}
        hideNavigation
        disableNavigation
        showOutsideDays={false}
        formatters={{
          formatWeekdayName: (value) => shortWeekdays[value.getDay()],
        }}
        className="bg-transparent p-0 [--cell-size:--spacing(6.5)] @min-[22rem]:[--cell-size:--spacing(7)] @min-[34rem]:[--cell-size:--spacing(8)]"
        modifiers={{
          past: { before: today },
          // Weekends get a quiet surface rather than a status color; today keeps its own marker.
          weekend: (value) =>
            isWeekend(value) && differenceInCalendarDays(value, today) !== 0,
        }}
        modifiersClassNames={{
          past: 'text-muted-foreground',
          weekend: 'bg-muted',
        }}
        classNames={{
          root: 'w-full @min-[22rem]:w-fit',
          month_caption: 'sr-only',
          month: 'flex w-full flex-col gap-1',
          weekdays: 'flex justify-between',
          weekday:
            'flex h-6 w-(--cell-size) items-center justify-center text-caption font-medium',
          week: 'mt-1 flex w-full justify-between',
          day: 'flex size-(--cell-size) items-center justify-center rounded-full p-0 text-center text-xs tabular-nums @min-[34rem]:text-sm',
          // Neighbouring cells paint later, so today needs its own layer to keep the halo on top.
          // The halo is mixed with the card color instead of translucent so a weekend circle cannot show through it.
          today:
            'relative z-10 bg-primary font-semibold text-primary-foreground ring-3 ring-[color-mix(in_oklab,var(--primary)_35%,var(--card))]',
        }}
        labels={{
          labelGrid: (value) => localized(value, 'MMMM yyyy'),
          labelWeekday: (value) => localized(value, 'EEEE'),
          labelGridcell: (value, modifiers) =>
            `${localized(value, 'EEEE, d MMMM yyyy')}${modifiers?.today ? ', დღეს' : ''}`,
        }}
      />
    </div>
  )
}
