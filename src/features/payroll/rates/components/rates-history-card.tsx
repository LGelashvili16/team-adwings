import { IconAlertCircle, IconHistory } from '@tabler/icons-react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { DataPagination } from '#/components/common/data-pagination'
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '#/components/ui/accordion'
import { Alert, AlertDescription } from '#/components/ui/alert'
import { Badge } from '#/components/ui/badge'
import { Skeleton } from '#/components/ui/skeleton'
import { formatGeorgianDateTime } from '#/lib/date-format'
import { rateDifferences, startsFromLabel } from '../payroll-rates.presentation'
import { payrollRatesHistoryQuery } from '../payroll-rates.queries'
import { RulesCard } from './rules-card'
import type { PayrollRatesHistoryEntry } from '../payroll-rates.types'

/**
 * Append-only audit of every change and cancellation. Collapsed by default so the editor stays
 * the focus; the page number lives in the URL so a shared link opens the same history page.
 */
export function RatesHistoryCard({
  actorId,
  page,
}: {
  actorId: string
  page: number
}) {
  const query = useQuery({
    ...payrollRatesHistoryQuery(actorId, page),
    placeholderData: keepPreviousData,
  })
  return (
    <RulesCard
      icon={IconHistory}
      title="ცვლილებების ისტორია"
      contentClassName="flex flex-col"
    >
      {query.isError && !query.data ? (
        <Alert variant="destructive" className="m-5 w-auto">
          <IconAlertCircle aria-hidden="true" />
          <AlertDescription>ისტორია ვერ ჩაიტვირთა.</AlertDescription>
        </Alert>
      ) : query.isPending ? (
        <div
          role="status"
          aria-busy="true"
          aria-label="ისტორია იტვირთება"
          className="flex flex-col gap-3 p-5"
        >
          {[0, 1, 2].map((row) => (
            <Skeleton
              key={row}
              aria-hidden="true"
              className="h-10 rounded-lg"
            />
          ))}
        </div>
      ) : query.data.entries.length === 0 ? (
        <p className="px-5 py-8 text-center text-sm text-muted-foreground">
          წესები ჯერ არ შეცვლილა. მოქმედებს საწყისი წესები.
        </p>
      ) : (
        <>
          <Accordion multiple className="px-5" aria-busy={query.isFetching}>
            {query.data.entries.map((entry) => (
              <HistoryItem
                key={entry.version}
                entry={entry}
                timezone={query.data.timezone}
              />
            ))}
          </Accordion>
          {query.data.total > query.data.pageSize ? (
            <div className="border-t px-5 py-3">
              <DataPagination
                page={query.data.page}
                total={query.data.total}
                pageSize={query.data.pageSize}
                renderLink={(historyPage) => (
                  <Link
                    to="/manage/payroll/rates"
                    search={{ historyPage }}
                    resetScroll={false}
                  />
                )}
              />
            </div>
          ) : null}
        </>
      )}
    </RulesCard>
  )
}

function HistoryItem({
  entry,
  timezone,
}: {
  entry: PayrollRatesHistoryEntry
  timezone: string
}) {
  const differences = entry.rules
    ? rateDifferences(entry.previousRules, entry.rules)
    : []
  return (
    <AccordionItem value={entry.version}>
      <AccordionTrigger className="items-center gap-3 py-3 hover:no-underline">
        <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1">
          {entry.kind === 'cancellation' ? (
            <Badge variant="destructive">გაუქმება</Badge>
          ) : entry.cancelled ? (
            <Badge variant="secondary">გაუქმებულია</Badge>
          ) : (
            <Badge variant="blue">ცვლილება</Badge>
          )}
          <span className="font-medium">
            {startsFromLabel(entry.effectiveMonth)}
          </span>
          <span className="text-caption font-normal text-muted-foreground">
            {entry.actorName} ·{' '}
            {formatGeorgianDateTime(entry.createdAt, timezone)}
          </span>
        </span>
      </AccordionTrigger>
      <AccordionContent className="flex flex-col gap-3 pb-4">
        <p>
          <span className="text-muted-foreground">მიზეზი: </span>
          {entry.reason}
        </p>
        {entry.kind === 'cancellation' ? (
          <p className="text-muted-foreground">
            ვერსია {entry.cancelsVersion} გაუქმდა. ამ თვიდან წინა წესები
            მოქმედებს.
          </p>
        ) : differences.length === 0 ? (
          <p className="text-muted-foreground">
            მნიშვნელობები წინა წესების იდენტურია.
          </p>
        ) : (
          <ul className="flex flex-col gap-1">
            {differences.map((difference) => (
              <li
                key={difference.label}
                className="flex flex-wrap items-center justify-between gap-x-3 tabular-nums"
              >
                <span className="text-muted-foreground">
                  {difference.label}
                </span>
                <span>
                  <span className="text-muted-foreground line-through">
                    {difference.before}
                  </span>{' '}
                  <span aria-label="ახალი მნიშვნელობა">→</span>{' '}
                  <span className="font-medium">{difference.after}</span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </AccordionContent>
    </AccordionItem>
  )
}
