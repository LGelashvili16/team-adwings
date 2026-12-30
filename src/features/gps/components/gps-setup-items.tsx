import { cn } from 'cn'
import { Badge } from '#/components/ui/badge'
import { tk905Password } from '../gps-setup-commands'
import { GpsSetupCommand } from './gps-setup-command'
import { GpsSetupInfo } from './gps-setup-info'
import type { ReactNode } from 'react'
import type { Tk905Command } from '../gps-setup-commands'
import type { GpsSetupInfoTopic } from './gps-setup-info'

/** One line explaining example values and the password in every command. */
export function GpsSetupNote() {
  return (
    <p className="text-caption">
      <span className="font-semibold text-sky-700 underline decoration-dotted decoration-1 underline-offset-4 dark:text-sky-300">
        ცისფერი
      </span>{' '}
      მნიშვნელობები მაგალითია. პაროლი:{' '}
      <span className="font-mono">{tk905Password}</span>
    </p>
  )
}

export function GpsSetupGroup({
  title,
  children,
}: {
  title: string
  children: ReactNode
}) {
  return (
    <section className="flex flex-col gap-3">
      <h3 className="text-caption font-medium">{title}</h3>
      <div className="flex flex-col gap-4">{children}</div>
    </section>
  )
}

/** A command under a short label, with an optional one-line hint. */
export function GpsSetupLabelledCommand({
  label,
  context,
  hint,
  info,
  command,
  unconfirmed = false,
}: {
  label: string
  /** Prefixes the accessible name when the label repeats across commands. */
  context?: string
  hint?: ReactNode
  /** Adds an info icon that explains the command. */
  info?: GpsSetupInfoTopic
  command: Tk905Command
  /** Not yet confirmed on our tracker: shown grayed out with a badge. */
  unconfirmed?: boolean
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <span
        className={cn(
          'flex flex-wrap items-center gap-2 text-label',
          unconfirmed && 'text-muted-foreground',
        )}
      >
        {label}
        {info && <GpsSetupInfo topic={info} />}
        {unconfirmed && <Badge variant="secondary">დასადასტურებელი</Badge>}
      </span>
      <GpsSetupCommand
        label={context ? `${context}, ${label}` : label}
        command={command}
        unconfirmed={unconfirmed}
      />
      {hint && <p className="text-caption">{hint}</p>}
    </div>
  )
}
