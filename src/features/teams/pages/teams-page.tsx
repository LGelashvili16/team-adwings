import { useMemo, useRef, useState } from 'react'
import { useForm, useStore } from '@tanstack/react-form'
import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import {
  createColumnHelper,
  tableFeatures,
  useTable,
} from '@tanstack/react-table'
import {
  IconArrowsSort,
  IconPlus,
  IconEdit,
  IconEye,
  IconCircleCheck,
  IconArchive,
  IconSearch,
  IconUsersGroup,
  IconX,
} from '@tabler/icons-react'
import { formatGeorgianDateTime } from '#/lib/date-format'
import { Button } from '#/components/ui/button'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from '#/components/ui/input-group'
import { Badge } from '#/components/ui/badge'
import { Skeleton } from '#/components/ui/skeleton'
import { Alert, AlertDescription } from '#/components/ui/alert'
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from '#/components/ui/sheet'
import { Field, FieldError, FieldLabel } from '#/components/ui/field'
import { Tabs, TabsList, TabsTrigger } from '#/components/ui/tabs'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '#/components/ui/table'
import { DataPagination } from '#/components/common/data-pagination'
import { useUrlFilterForm } from '#/hooks/use-url-filter-form'
import { TeamEditor } from '../components/team-editor'
import {
  teamSearchFormSchema,
  teamSearchSchema,
  teamsPageSize,
} from '../teams.schemas'
import { teamsQuery } from '../teams.queries'
import type { TeamSearch } from '../teams.schemas'
import { LoadErrorAlert } from '#/components/common/load-error-alert'

type Team = {
  id: string
  name: string
  active: boolean
  version: number
  createdAt: Date
  memberCount: number
  leaderName: string | null
}
const features = tableFeatures({})
const helper = createColumnHelper<typeof features, Team>()
const empty: Array<Team> = []

export function TeamsPage({
  actorId,
  search,
  onSearch,
}: {
  actorId: string
  search: TeamSearch
  onSearch: (next: TeamSearch, replace?: boolean) => void
}) {
  const query = useQuery(teamsQuery(actorId, { ...search, team: undefined }))
  const detail = useQuery({
    ...teamsQuery(actorId, search),
    enabled: Boolean(search.team),
  })
  const [creating, setCreating] = useState(false)
  // Opening a team from the URL replaces an unsaved create draft.
  if (creating && search.team) setCreating(false)
  const [saving, setSaving] = useState(false)
  const sheetRef = useRef<HTMLDivElement>(null)
  const selected = detail.data?.selected
  const searchForm = useForm({
    defaultValues: { q: search.q },
    validators: { onChange: teamSearchFormSchema },
  })
  const draft = useStore(searchForm.store, (state) => state.values.q)
  const { claimNavigation } = useUrlFilterForm({
    form: searchForm,
    appliedKey: search.q,
    urlValues: { q: search.q },
    draft,
    isDraftApplied: draft.trim() === search.q,
    onDebouncedCommit: (q) => {
      const parsed = teamSearchSchema.safeParse({ ...search, q, page: 1 })
      if (parsed.success && claimNavigation(parsed.data.q)) {
        onSearch(parsed.data, true)
      }
    },
  })
  const columns = useMemo(
    () =>
      helper.columns([
        helper.accessor('name', {
          header: () => (
            <Link
              to="/manage/teams"
              search={{
                ...search,
                sort: 'name',
                page: 1,
              }}
              className="inline-flex items-center gap-2 text-primary underline-offset-4 hover:underline"
            >
              გუნდი <IconArrowsSort className="size-4" aria-hidden="true" />
            </Link>
          ),
          cell: ({ row }) => (
            <Link
              to="/manage/teams"
              search={{ ...search, team: row.original.id }}
              className="font-medium text-primary hover:underline"
            >
              {row.original.name}
            </Link>
          ),
        }),
        helper.accessor('memberCount', {
          header: 'წევრები',
          cell: ({ row }) => (
            <span className="tabular-nums">{row.original.memberCount}</span>
          ),
        }),
        helper.accessor('leaderName', {
          header: 'ხელმძღვანელი',
          cell: ({ row }) => (
            <span
              className={
                row.original.leaderName ? undefined : 'text-muted-foreground'
              }
            >
              {row.original.leaderName ?? 'არ არის მითითებული'}
            </span>
          ),
        }),
        helper.accessor('active', {
          header: 'სტატუსი',
          cell: ({ row }) => (
            <Badge variant={row.original.active ? 'green' : 'secondary'}>
              {row.original.active ? 'მოქმედი' : 'გაუქმებული'}
            </Badge>
          ),
        }),
        helper.accessor('createdAt', {
          header: () => (
            <Link
              to="/manage/teams"
              search={{ ...search, sort: 'newest', page: 1 }}
              className="inline-flex items-center gap-2 text-primary underline-offset-4 hover:underline"
            >
              შექმნის თარიღი{' '}
              <IconArrowsSort className="size-4" aria-hidden="true" />
            </Link>
          ),
          cell: ({ row }) => (
            <time dateTime={new Date(row.original.createdAt).toISOString()}>
              {formatGeorgianDateTime(
                new Date(row.original.createdAt).toISOString(),
                'Asia/Tbilisi',
              )}
            </time>
          ),
        }),
        helper.display({
          id: 'actions',
          header: 'მოქმედება',
          cell: ({ row }) => (
            <Button
              type="button"
              variant="outline"
              size="sm"
              depth="raised"
              aria-label={`${row.original.name}: ${row.original.active ? 'რედაქტირება' : 'ნახვა'}`}
              onClick={() => onSearch({ ...search, team: row.original.id })}
            >
              {row.original.active ? (
                <IconEdit data-icon="inline-start" aria-hidden="true" />
              ) : (
                <IconEye data-icon="inline-start" aria-hidden="true" />
              )}
              {row.original.active ? 'რედაქტირება' : 'ნახვა'}
            </Button>
          ),
        }),
      ]),
    [search, onSearch],
  )
  const table = useTable({
    features,
    columns,
    data: query.data?.items ?? empty,
    getRowId: (row) => row.id,
  })
  return (
    <div className="flex flex-col gap-section-gap">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h1 className="text-page-title">გუნდები</h1>
        <Button
          depth="raised"
          className="w-full sm:w-auto"
          onClick={() => {
            setCreating(true)
          }}
        >
          <IconPlus data-icon="inline-start" aria-hidden="true" />
          გუნდის შექმნა
        </Button>
      </div>
      <Tabs
        value={search.status}
        onValueChange={(status) => {
          const parsed = teamSearchSchema.safeParse({
            ...search,
            status,
            page: 1,
            team: undefined,
          })
          if (parsed.success) onSearch(parsed.data)
        }}
      >
        <TabsList size="page" aria-label="გუნდის სტატუსი">
          <TabsTrigger value="active">
            <IconCircleCheck aria-hidden="true" />
            მოქმედი
          </TabsTrigger>
          <TabsTrigger value="inactive">
            <IconArchive aria-hidden="true" />
            გაუქმებული
          </TabsTrigger>
        </TabsList>
      </Tabs>
      <div className="flex min-w-0 flex-col gap-group-gap">
        <searchForm.Field name="q">
          {(field) => (
            <Field
              className="w-full min-w-0 md:w-72"
              data-invalid={!field.state.meta.isValid}
            >
              <FieldLabel htmlFor="teams-search" className="sr-only">
                გუნდის ძიება
              </FieldLabel>
              <InputGroup className="h-control-md rounded-full px-1">
                <InputGroupAddon>
                  <IconSearch
                    className="size-icon-sm md:size-icon-md"
                    aria-hidden="true"
                  />
                </InputGroupAddon>
                <InputGroupInput
                  id="teams-search"
                  className="h-full"
                  placeholder="გუნდის სახელი"
                  value={draft}
                  maxLength={100}
                  onChange={(e) => field.handleChange(e.target.value)}
                  aria-invalid={!field.state.meta.isValid}
                />
                {draft ? (
                  <InputGroupAddon align="inline-end">
                    <InputGroupButton
                      size="icon-xs"
                      className="rounded-full"
                      aria-label="ძიების გასუფთავება"
                      onClick={() => field.handleChange('')}
                    >
                      <IconX aria-hidden="true" />
                    </InputGroupButton>
                  </InputGroupAddon>
                ) : null}
              </InputGroup>
              <FieldError errors={field.state.meta.errors} />
            </Field>
          )}
        </searchForm.Field>
        {query.isPending ? (
          <div role="status" aria-busy="true">
            <span className="sr-only">გუნდები იტვირთება</span>
            <Skeleton className="h-48 w-full rounded-2xl" aria-hidden="true" />
          </div>
        ) : query.isError ? (
          <LoadErrorAlert
            onRetry={() => query.refetch()}
            retrying={query.isFetching}
          >
            გუნდები ვერ ჩაიტვირთა. განაახლეთ გვერდი.
          </LoadErrorAlert>
        ) : (
          <div className="overflow-hidden rounded-2xl border bg-card shadow-card">
            <Table>
              <TableHeader className="bg-muted/40">
                {table.getHeaderGroups().map((group) => (
                  <TableRow key={group.id}>
                    {group.headers.map((header) => (
                      <TableHead
                        key={header.id}
                        className="h-10 px-4 text-xs md:h-11 md:text-sm"
                        aria-sort={
                          header.column.id === 'name' && search.sort === 'name'
                            ? 'ascending'
                            : header.column.id === 'createdAt' &&
                                search.sort === 'newest'
                              ? 'descending'
                              : undefined
                        }
                      >
                        <table.FlexRender header={header} />
                      </TableHead>
                    ))}
                  </TableRow>
                ))}
              </TableHeader>
              <TableBody>
                {table.getRowModel().rows.map((row) => (
                  <TableRow key={row.id}>
                    {row.getAllCells().map((cell) => (
                      <TableCell
                        key={cell.id}
                        className="px-4 py-2.5 text-xs md:py-3.5 md:text-sm"
                      >
                        <table.FlexRender cell={cell} />
                      </TableCell>
                    ))}
                  </TableRow>
                ))}
                {!query.data.items.length && (
                  <TableRow>
                    <TableCell colSpan={6} className="px-4 py-6">
                      {search.q
                        ? 'გუნდები ვერ მოიძებნა.'
                        : query.data.total > 0
                          ? 'ამ გვერდზე გუნდები არ არის.'
                          : 'ამ სიაში გუნდები ჯერ არ არის.'}
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
            <div className="border-t px-4 py-3 md:py-4">
              <DataPagination
                page={search.page}
                total={query.data.total}
                pageSize={teamsPageSize}
                renderLink={(page) => (
                  <Link to="/manage/teams" search={{ ...search, page }} />
                )}
              />
            </div>
          </div>
        )}
      </div>
      <Sheet
        open={creating || Boolean(search.team)}
        onOpenChange={(open) => {
          if (!open && !saving) {
            setCreating(false)
            if (search.team) onSearch({ ...search, team: undefined })
          }
        }}
      >
        <SheetContent
          ref={sheetRef}
          initialFocus={sheetRef}
          showCloseButton={!saving}
          className="gap-0 data-[side=right]:w-full data-[side=right]:sm:max-w-xl"
        >
          <SheetHeader className="shrink-0 border-b border-border/60 px-5 py-4 pr-14 sm:px-6 sm:pr-14">
            <SheetTitle className="flex items-center gap-2.5 text-card-title">
              <span className="flex size-8 shrink-0 items-center justify-center rounded-xl border border-border/60 bg-muted/70 text-muted-foreground">
                <IconUsersGroup className="size-4" aria-hidden="true" />
              </span>
              {creating ? 'გუნდის შექმნა' : (selected?.name ?? 'გუნდი')}
            </SheetTitle>
          </SheetHeader>
          {creating || selected ? (
            <TeamEditor
              key={creating ? 'new' : selected?.id}
              actorId={actorId}
              onBusyChange={setSaving}
              team={creating ? null : (selected ?? null)}
              onClose={() => {
                setCreating(false)
                if (search.team) onSearch({ ...search, team: undefined })
              }}
            />
          ) : detail.isPending ? (
            <div role="status" aria-busy="true" className="p-6">
              <span className="sr-only">გუნდი იტვირთება</span>
              <Skeleton className="h-72 w-full" aria-hidden="true" />
            </div>
          ) : (
            <Alert className="m-6">
              <AlertDescription>გუნდი ვერ მოიძებნა.</AlertDescription>
            </Alert>
          )}
        </SheetContent>
      </Sheet>
    </div>
  )
}
