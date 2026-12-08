import { useState } from 'react'
import {
  IconGps,
  IconLocationOff,
  IconUser,
  IconUserExclamation,
} from '@tabler/icons-react'
import { Alert, AlertDescription } from '#/components/ui/alert'
import { Badge } from '#/components/ui/badge'
import { Button } from '#/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '#/components/ui/card'
import { canAssignJobs } from '../jobs.rules'
import { JobAssignmentEditor } from './job-assignment-editor'
import { JobPersonAvatar } from './job-person-avatar'
import type { Actor } from '#/lib/authorization/actor'
import type { JobDetail } from '../jobs.types'

export function JobAssignmentsCard({
  actor,
  job,
}: {
  actor: Actor
  job: JobDetail
}) {
  const [editor, setEditor] = useState<{ job: JobDetail; key: number } | null>(
    null,
  )
  const [open, setOpen] = useState(false)
  const editable =
    canAssignJobs(actor) && !['completed', 'rejected'].includes(job.status)
  const { employees, team, gpsDevice } = job.assignments
  return (
    <>
      <Card size="sm" className="shrink-0">
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-1">
          <CardTitle className="text-card-title flex shrink-0 items-center gap-1.5 whitespace-nowrap">
            <IconUser
              className="size-icon-md shrink-0 text-muted-foreground"
              aria-hidden="true"
            />
            შემსრულებლები<Badge variant="secondary">{employees.length}</Badge>
          </CardTitle>
          {editable ? (
            <Button
              type="button"
              variant="outline"
              depth="raised"
              size="sm"
              className="px-2"
              aria-label="შემსრულებლების დამატება"
              onClick={() => {
                setEditor((current) => ({ job, key: (current?.key ?? 0) + 1 }))
                setOpen(true)
              }}
            >
              {employees.length || team || gpsDevice ? 'შეცვლა' : 'დამატება'}
            </Button>
          ) : null}
        </CardHeader>
        <CardContent className="flex flex-col gap-3.5 md:gap-4">
          {employees.length ? (
            <ul
              className="flex max-h-64 flex-col gap-2.5 overflow-y-auto md:gap-3"
              aria-label="დამატებული შემსრულებლები"
            >
              {employees.map((person) => (
                <li
                  key={person.id}
                  className="flex items-center gap-2.5 md:gap-3"
                >
                  <JobPersonAvatar name={person.name} />
                  <div className="min-w-0">
                    <p className="text-xs font-medium break-words md:text-sm">
                      {person.name}
                    </p>
                    {person.jobTitle ? (
                      <p className="text-caption break-words">
                        {person.jobTitle}
                      </p>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <Alert variant="warning">
              <IconUserExclamation aria-hidden="true" />
              <AlertDescription>
                შემსრულებლები ჯერ არ არიან დამატებული.
              </AlertDescription>
            </Alert>
          )}
          {gpsDevice ? (
            <dl className="flex flex-col gap-3 border-t pt-3 text-xs md:text-sm">
              <div className="flex items-start gap-2">
                <IconGps
                  className="mt-0.5 size-icon-sm shrink-0 text-muted-foreground"
                  aria-hidden="true"
                />
                <div className="min-w-0">
                  <dt className="text-caption">GPS მოწყობილობა</dt>
                  <dd className="break-words">{gpsDevice.name}</dd>
                </div>
              </div>
            </dl>
          ) : (
            <Alert variant="warning">
              <IconLocationOff aria-hidden="true" />
              <AlertDescription>
                GPS მოწყობილობა ჯერ არ არის დამატებული.
              </AlertDescription>
            </Alert>
          )}
        </CardContent>
      </Card>
      {editor ? (
        <JobAssignmentEditor
          key={editor.key}
          actor={actor}
          job={editor.job}
          open={open}
          onOpenChange={setOpen}
        />
      ) : null}
    </>
  )
}
