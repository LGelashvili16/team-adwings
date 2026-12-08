import { useState } from 'react'
import { useForm, useStore } from '@tanstack/react-form'
import { useQuery } from '@tanstack/react-query'
import { useUrlFilterForm } from '#/hooks/use-url-filter-form'
import { jobLocationsQueryOptions, jobsQueryOptions } from '../jobs.queries'
import { jobMapSearchSchema } from '../jobs.schemas'
import type { ResolvedLocation } from '../job-locations.types'
import type { JobSearch, JobSummary } from '../jobs.types'

export type MapSearchItem =
  | { type: 'location'; key: string; label: string; location: ResolvedLocation }
  | { type: 'job'; key: string; label: string; job: JobSummary }

export function useJobMapSearch(
  actorId: string,
  search: JobSearch,
  onQueryChange: (q: string) => void,
) {
  const [open, setOpen] = useState(false)
  const [minimized, setMinimized] = useState(true)
  /** The search text the result queries use, settled after the typing pause. */
  const [settledQuery, setSettledQuery] = useState(search.q)
  const form = useForm({
    defaultValues: { q: search.q },
    validators: { onChange: jobMapSearchSchema, onSubmit: jobMapSearchSchema },
  })
  const value = useStore(form.store, (state) => state.values.q)
  const query = value.trim()
  const valid = jobMapSearchSchema.safeParse({ q: query }).success
  const { claimNavigation } = useUrlFilterForm({
    // A URL change from Back/Forward or a link settles its text at once.
    form: {
      reset: (values: { q: string }) => {
        form.reset(values)
        setSettledQuery(values.q)
      },
    },
    appliedKey: search.q,
    urlValues: { q: search.q },
    draft: query,
    // Settling also covers text that matches the URL or is invalid, so the
    // result lists know when typing has paused.
    isDraftApplied: query === settledQuery,
    onDebouncedCommit: (next) => {
      setSettledQuery(next)
      if (valid && claimNavigation(next)) onQueryChange(next)
    },
    delayMs: 500,
  })
  const ready = open && !minimized && valid && settledQuery === query
  const addresses = useQuery({
    ...jobLocationsQueryOptions(actorId, settledQuery),
    enabled: ready && settledQuery.length >= 3,
  })
  const jobs = useQuery({
    ...jobsQueryOptions(actorId, { ...search, q: settledQuery, page: 1 }),
    enabled: ready && settledQuery.length >= 2,
    refetchInterval: false,
    refetchOnWindowFocus: false,
  })
  const locations: Array<MapSearchItem> = []
  const labels = new Set<string>()
  if (ready && query.length >= 3)
    for (const location of addresses.data ?? []) {
      const label = location.labelKa ?? location.labelEn ?? ''
      // OSM often splits a street into several ways with identical display names.
      if (!label || labels.has(label)) continue
      labels.add(label)
      locations.push({
        type: 'location',
        key: location.sourceId,
        label,
        location,
      })
    }
  // Attribution follows the service that actually answered this search.
  const addressSources = [
    ...new Set(
      locations.flatMap((item) =>
        item.type === 'location' ? [item.location.source] : [],
      ),
    ),
  ]
  const work: Array<MapSearchItem> =
    ready && query.length >= 2
      ? (jobs.data?.items ?? [])
          .slice(0, 5)
          .map((job) => ({ type: 'job', key: job.id, label: job.title, job }))
      : []
  return {
    form,
    value,
    query,
    valid,
    open,
    setOpen,
    minimized,
    setMinimized,
    locations,
    addressSources,
    work,
    items: [...locations, ...work],
    addressLoading: query.length >= 3 && (!ready || addresses.isFetching),
    jobsLoading: query.length >= 2 && (!ready || jobs.isFetching),
    addressError: ready && query.length >= 3 && addresses.isError,
    jobsError: ready && query.length >= 2 && jobs.isError,
    jobsTotal: ready && query.length >= 2 ? (jobs.data?.total ?? 0) : 0,
  }
}
export type JobMapSearchModel = ReturnType<typeof useJobMapSearch>
