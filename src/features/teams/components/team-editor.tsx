import { useRef, useState, useId } from 'react'
import { useForm } from '@tanstack/react-form'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import {
  IconArchive,
  IconChevronDown,
  IconDeviceFloppy,
  IconHistory,
  IconRestore,
  IconTrash,
  IconUsers,
  IconUsersGroup,
} from '@tabler/icons-react'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '#/components/ui/collapsible'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '#/components/ui/dialog'
import { Button } from '#/components/ui/button'
import { Input } from '#/components/ui/input'
import { Badge } from '#/components/ui/badge'
import { Spinner } from '#/components/ui/spinner'
import { Alert, AlertDescription } from '#/components/ui/alert'
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from '#/components/ui/field'
import { SheetFooter } from '#/components/ui/sheet'
import {
  Card,
  CardHeader,
  CardTitle,
  CardContent,
  CardAction,
} from '#/components/ui/card'
import { TeamMemberPicker } from './team-member-picker'
import { deleteTeam, restoreTeam, saveTeam } from '../teams.functions'
import { teamDraftSchema } from '../teams.schemas'
import { teamsKey } from '../teams.queries'
import { TeamWorkflowError } from '../teams.rules'
import type { readTeams } from '../teams.functions'
import type { TeamDraft, TeamSave } from '../teams.schemas'

type Detail = NonNullable<
  Extract<
    Awaited<ReturnType<typeof readTeams>>,
    { ok: true }
  >['value']['selected']
>
export type TeamCandidate = {
  userId: string
  name: string
  teamId: string | null
  teamName: string | null
}

export function TeamEditor({
  actorId,
  team,
  onClose,
  onBusyChange,
}: {
  actorId: string
  team: Detail | null
  onClose: () => void
  onBusyChange: (busy: boolean) => void
}) {
  // Keep the loaded revision with the draft so background refetches cannot authorize stale edits.
  const [initial] = useState(team)
  const nameId = useId()
  const formId = useId()
  const client = useQueryClient()
  const [error, setError] = useState('')
  const [confirmDelete, setConfirmDelete] = useState(false)
  const deleteDialogRef = useRef<HTMLDivElement>(null)
  const [availabilityPending, setAvailabilityPending] = useState(false)
  async function changeAvailability(action: 'delete' | 'restore') {
    if (!initial) return
    setAvailabilityPending(true)
    onBusyChange(true)
    try {
      const result = await (action === 'delete' ? deleteTeam : restoreTeam)({
        data: { id: initial.id, version: initial.version },
      })
      if (!result.ok) throw new TeamWorkflowError(result.message)
      toast.success(
        action === 'delete' ? 'გუნდი წაიშალა.' : 'გუნდი აღდგენილია.',
      )
      await client.invalidateQueries({ queryKey: teamsKey(actorId) })
      setConfirmDelete(false)
      onClose()
    } catch (failure) {
      toast.error(
        failure instanceof TeamWorkflowError
          ? failure.message
          : 'მოქმედება ვერ შესრულდა. სცადეთ ხელახლა.',
      )
    } finally {
      setAvailabilityPending(false)
      onBusyChange(false)
    }
  }
  const [people, setPeople] = useState<
    Record<string, { name: string; teamName: string | null } | undefined>
  >(() =>
    Object.fromEntries(
      (team?.members ?? []).map((member) => [
        member.userId,
        { name: member.name, teamName: null },
      ]),
    ),
  )
  const mutation = useMutation({
    mutationFn: async (data: TeamSave) => {
      const result = await saveTeam({ data })
      if (!result.ok) throw new TeamWorkflowError(result.message)
      return result.value
    },
    retry: false,
  })
  const [defaultValues] = useState<TeamDraft>(() => ({
    name: initial?.name ?? '',
    members: (initial?.members ?? []).map((member) => ({
      userId: member.userId,
      fromTeamId: initial!.id,
    })),
    leaderId: initial?.members.find((member) => member.leader)?.userId ?? null,
    active: initial?.active ?? true,
  }))
  const form = useForm({
    defaultValues,
    validators: { onChange: teamDraftSchema, onSubmit: teamDraftSchema },
    onSubmit: async ({ value }) => {
      setError('')
      onBusyChange(true)
      try {
        await mutation.mutateAsync({
          ...value,
          name: value.name.trim(),
          id: initial?.id ?? null,
          version: initial?.version ?? null,
        })
        toast.success('გუნდის ცვლილებები შენახულია.')
        await client.invalidateQueries({ queryKey: teamsKey(actorId) })
        onClose()
      } catch (failure) {
        const message =
          failure instanceof TeamWorkflowError
            ? failure.message
            : 'შენახვა ვერ მოხერხდა. გადაამოწმეთ კავშირი და წვდომა.'
        setError(message)
        toast.error(message)
      } finally {
        onBusyChange(false)
      }
    },
  })
  return (
    <>
      <form
        id={formId}
        noValidate
        className="min-h-0 flex-1 overflow-y-auto px-5 py-5 sm:px-6"
        onSubmit={(event) => {
          event.preventDefault()
          void form.handleSubmit()
        }}
      >
        <FieldGroup className="gap-4">
          {error && (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}
          <Card className="gap-0 overflow-hidden rounded-2xl py-0 shadow-card">
            <CardHeader className="border-b border-border/60 bg-muted/20 px-4 py-3.5 sm:px-5">
              <CardTitle className="flex items-center gap-2.5 text-card-title">
                <span className="flex size-7 shrink-0 items-center justify-center rounded-lg border border-border/60 bg-muted/70 text-muted-foreground">
                  <IconUsersGroup className="size-3.5" aria-hidden="true" />
                </span>
                გუნდის ინფორმაცია
              </CardTitle>
            </CardHeader>
            <CardContent className="p-4 sm:p-5">
              <form.Field name="name">
                {(field) => (
                  <Field data-invalid={!field.state.meta.isValid}>
                    <FieldLabel htmlFor={nameId}>
                      გუნდის სახელი{' '}
                      <span aria-hidden="true" className="text-destructive">
                        *
                      </span>
                    </FieldLabel>
                    <Input
                      id={nameId}
                      required
                      className="h-control-md"
                      disabled={mutation.isPending || initial?.active === false}
                      value={field.state.value}
                      onBlur={field.handleBlur}
                      onChange={(event) =>
                        field.handleChange(event.target.value)
                      }
                      aria-invalid={!field.state.meta.isValid}
                    />
                    <FieldError errors={field.state.meta.errors} />
                  </Field>
                )}
              </form.Field>
            </CardContent>
          </Card>
          <form.Subscribe selector={(state) => state.values}>
            {(draft) => (
              <>
                <Card className="gap-0 overflow-hidden rounded-2xl py-0 shadow-card">
                  <CardHeader className="flex items-center justify-between border-b border-border/60 bg-muted/20 px-4 py-3.5 sm:px-5">
                    <CardTitle className="flex items-center gap-2.5 text-card-title">
                      <span className="flex size-7 shrink-0 items-center justify-center rounded-lg border border-border/60 bg-muted/70 text-muted-foreground">
                        <IconUsers className="size-3.5" aria-hidden="true" />
                      </span>
                      გუნდის წევრები
                    </CardTitle>
                    <CardAction>
                      <Badge variant="secondary" className="tabular-nums">
                        {draft.members.length}
                      </Badge>
                    </CardAction>
                  </CardHeader>
                  <CardContent className="p-4 sm:p-5">
                    {!draft.members.length ? (
                      <p className="rounded-xl border border-dashed border-border/70 bg-muted/15 px-4 py-5 text-center text-sm text-muted-foreground">
                        დაამატეთ თანამშრომლები ქვემოთ მოცემული სიიდან.
                      </p>
                    ) : (
                      <div className="divide-y divide-border/60">
                        {draft.members.map((member) => (
                          <div
                            key={member.userId}
                            className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                          >
                            <div className="min-w-0 flex-1 space-y-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <p className="text-sm font-medium break-words">
                                  {people[member.userId]?.name}
                                </p>
                                {draft.leaderId === member.userId && (
                                  <Badge>ხელმძღვანელი</Badge>
                                )}
                              </div>
                              {member.fromTeamId &&
                                member.fromTeamId !== initial?.id && (
                                  <p className="text-caption">
                                    შენახვისას დატოვებს გუნდს „
                                    {people[member.userId]?.teamName}“.
                                  </p>
                                )}
                            </div>
                            {initial?.active !== false && (
                              <div className="flex flex-wrap gap-2">
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  depth="raised"
                                  disabled={mutation.isPending}
                                  onClick={() =>
                                    form.setFieldValue(
                                      'leaderId',
                                      draft.leaderId === member.userId
                                        ? null
                                        : member.userId,
                                    )
                                  }
                                >
                                  {draft.leaderId === member.userId
                                    ? 'ხელმძღვანელობის მოხსნა'
                                    : 'ხელმძღვანელად არჩევა'}
                                </Button>
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="destructive"
                                  depth="raised"
                                  disabled={mutation.isPending}
                                  onClick={() => {
                                    form.setFieldValue(
                                      'members',
                                      draft.members.filter(
                                        (person) =>
                                          person.userId !== member.userId,
                                      ),
                                    )
                                    if (draft.leaderId === member.userId)
                                      form.setFieldValue('leaderId', null)
                                  }}
                                >
                                  <IconTrash
                                    data-icon="inline-start"
                                    aria-hidden="true"
                                  />
                                  ამოღება
                                </Button>
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                    <form.Field name="members">
                      {(field) => (
                        <FieldError errors={field.state.meta.errors} />
                      )}
                    </form.Field>
                    <form.Field name="leaderId">
                      {(field) => (
                        <FieldError errors={field.state.meta.errors} />
                      )}
                    </form.Field>
                  </CardContent>
                </Card>
                {initial?.active !== false && (
                  <TeamMemberPicker
                    actorId={actorId}
                    currentTeamId={initial?.id ?? null}
                    selected={draft.members.map((member) => member.userId)}
                    disabled={mutation.isPending || !draft.active}
                    onAdd={(person) => {
                      setPeople((current) => ({
                        ...current,
                        [person.userId]: {
                          name: person.name,
                          teamName: person.teamName,
                        },
                      }))
                      form.setFieldValue('members', [
                        ...draft.members,
                        { userId: person.userId, fromTeamId: person.teamId },
                      ])
                    }}
                  />
                )}
                {initial && (
                  <Card className="gap-0 overflow-hidden rounded-2xl py-0 shadow-card">
                    <Collapsible className="group/history">
                      <CollapsibleTrigger
                        render={
                          <button
                            type="button"
                            className="flex w-full items-center justify-between gap-3 bg-muted/20 px-4 py-3.5 text-left transition-colors hover:bg-muted/35 sm:px-5"
                          />
                        }
                      >
                        <span className="flex items-center gap-2.5 text-card-title">
                          <span className="flex size-7 shrink-0 items-center justify-center rounded-lg border border-border/60 bg-muted/70 text-muted-foreground">
                            <IconHistory
                              className="size-3.5"
                              aria-hidden="true"
                            />
                          </span>
                          ცვლილებების ისტორია
                        </span>
                        <span className="flex items-center gap-2">
                          <Badge variant="secondary" className="tabular-nums">
                            {initial.history.length}
                          </Badge>
                          <IconChevronDown
                            className="size-4 text-muted-foreground transition-transform group-data-[panel-open]/history:rotate-180"
                            aria-hidden="true"
                          />
                        </span>
                      </CollapsibleTrigger>
                      <CollapsibleContent>
                        <div className="divide-y divide-border/60 border-t border-border/60 px-4 py-2 sm:px-5">
                          {initial.history.map((event) => (
                            <div
                              key={event.id}
                              className="flex flex-col gap-0.5 py-3 text-sm"
                            >
                              <div className="flex flex-wrap items-baseline justify-between gap-2">
                                <p className="font-medium">
                                  {event.actorName}
                                  {event.subjectName
                                    ? ` · ${event.subjectName}`
                                    : ''}
                                </p>
                                <time
                                  dateTime={new Date(
                                    event.createdAt,
                                  ).toISOString()}
                                  className="text-caption tabular-nums"
                                >
                                  {new Intl.DateTimeFormat('ka-GE', {
                                    dateStyle: 'short',
                                    timeStyle: 'short',
                                    hourCycle: 'h23',
                                    timeZone: 'Asia/Tbilisi',
                                  }).format(new Date(event.createdAt))}
                                </time>
                              </div>
                              <p className="text-muted-foreground">
                                {
                                  (
                                    {
                                      created: 'გუნდი შეიქმნა',
                                      renamed: 'სახელი შეიცვალა',
                                      member_added: 'წევრი დაემატა',
                                      member_removed: 'წევრი ამოღებულია',
                                      leader_changed: 'ხელმძღვანელი შეიცვალა',
                                      deactivated: 'გუნდი გაუქმდა',
                                      reactivated: 'გუნდი აღდგა',
                                    } as Record<string, string>
                                  )[event.action]
                                }
                                {event.details.name
                                  ? ` · ${event.details.name}`
                                  : ''}
                              </p>
                            </div>
                          ))}
                        </div>
                      </CollapsibleContent>
                    </Collapsible>
                  </Card>
                )}
                {initial && (
                  <Card className="gap-0 overflow-hidden rounded-2xl border-border/70 py-0 shadow-card">
                    <CardContent className="flex flex-col gap-3 p-4 sm:p-5">
                      <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center">
                        {initial.active ? (
                          <Button
                            type="button"
                            variant={draft.active ? 'warning' : 'outline'}
                            depth="raised"
                            className="w-full sm:w-auto"
                            disabled={
                              mutation.isPending || draft.members.length > 0
                            }
                            onClick={() =>
                              form.setFieldValue('active', !draft.active)
                            }
                          >
                            <IconArchive
                              data-icon="inline-start"
                              aria-hidden="true"
                            />
                            {draft.active
                              ? 'გუნდის გაუქმება'
                              : 'გაუქმების მოხსნა'}
                          </Button>
                        ) : (
                          <Button
                            type="button"
                            variant="outline"
                            depth="raised"
                            className="w-full sm:w-auto"
                            disabled={availabilityPending}
                            onClick={() => {
                              void changeAvailability('restore')
                            }}
                          >
                            <IconRestore
                              data-icon="inline-start"
                              aria-hidden="true"
                            />
                            გუნდის აღდგენა
                          </Button>
                        )}
                        <Button
                          type="button"
                          variant="destructive"
                          depth="raised"
                          className="w-full sm:w-auto"
                          disabled={availabilityPending || mutation.isPending}
                          onClick={() => setConfirmDelete(true)}
                        >
                          <IconTrash
                            data-icon="inline-start"
                            aria-hidden="true"
                          />
                          გუნდის სამუდამოდ წაშლა
                        </Button>
                      </div>
                      {initial.active && !draft.active && (
                        <Alert>
                          <AlertDescription>
                            გუნდი გაუქმდება ცვლილებების შენახვისას.
                          </AlertDescription>
                        </Alert>
                      )}
                    </CardContent>
                  </Card>
                )}
              </>
            )}
          </form.Subscribe>
        </FieldGroup>
      </form>
      <Dialog
        open={confirmDelete}
        onOpenChange={(open) => {
          if (!availabilityPending) setConfirmDelete(open)
        }}
      >
        <DialogContent
          ref={deleteDialogRef}
          initialFocus={deleteDialogRef}
          className="rounded-2xl shadow-popover outline-none"
        >
          <DialogHeader>
            <DialogTitle className="text-card-title">
              გუნდის სამუდამოდ წაშლა
            </DialogTitle>
            <DialogDescription>
              გუნდი „{initial?.name}“ წაიშლება და მისი წევრები გათავისუფლდებიან.
              მოქმედების გაუქმება შეუძლებელია. ისტორია აუდიტისთვის შეინახება.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              depth="raised"
              className="w-full sm:w-auto"
              disabled={availabilityPending}
              onClick={() => setConfirmDelete(false)}
            >
              დაბრუნება
            </Button>
            <Button
              type="button"
              variant="destructive"
              depth="raised"
              className="w-full sm:w-auto"
              disabled={availabilityPending}
              aria-busy={availabilityPending}
              onClick={() => {
                void changeAvailability('delete')
              }}
            >
              {availabilityPending ? (
                <Spinner />
              ) : (
                <IconTrash data-icon="inline-start" aria-hidden="true" />
              )}
              წაშლა
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <SheetFooter className="shrink-0 flex-col-reverse gap-2 border-t border-border/60 px-5 py-4 sm:flex-row sm:justify-end sm:px-6">
        <Button
          type="button"
          variant="outline"
          depth="raised"
          className="w-full sm:w-auto"
          disabled={mutation.isPending}
          onClick={onClose}
        >
          გაუქმება
        </Button>
        {initial?.active !== false && (
          <Button
            type="submit"
            form={formId}
            depth="raised"
            className="w-full sm:w-auto"
            disabled={mutation.isPending}
            aria-busy={mutation.isPending}
          >
            {mutation.isPending ? (
              <Spinner data-icon="inline-start" aria-hidden="true" />
            ) : (
              <IconDeviceFloppy data-icon="inline-start" aria-hidden="true" />
            )}
            შენახვა
          </Button>
        )}
      </SheetFooter>
    </>
  )
}
