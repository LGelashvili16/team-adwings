import { useRef, useState } from 'react'
import { IconCheck, IconCopy } from '@tabler/icons-react'
import { cn } from 'cn'
import { toast } from 'sonner'
import { Button } from '#/components/ui/button'
import { tk905CommandText } from '../gps-setup-commands'
import type { Tk905Command } from '../gps-setup-commands'

/**
 * One SMS command with a copy action. Example values are tinted and dotted
 * underlined, so the command still reads as one string while showing what to
 * replace in the SMS app.
 */
export function GpsSetupCommand({
  label,
  command,
  unconfirmed = false,
  className,
}: {
  label: string
  command: Tk905Command
  /** Grays the command out and disables copying until it is confirmed. */
  unconfirmed?: boolean
  className?: string
}) {
  const [copied, setCopied] = useState(false)
  const timer = useRef<number | undefined>(undefined)
  const text = tk905CommandText(command)

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text)
      toast.success('ბრძანება დაკოპირდა.')
      setCopied(true)
      window.clearTimeout(timer.current)
      timer.current = window.setTimeout(() => setCopied(false), 1800)
    } catch {
      toast.error('კოპირება ვერ მოხერხდა.')
    }
  }

  return (
    <div
      className={cn(
        'flex min-w-0 items-center gap-2 rounded-xl border border-border/70 bg-muted/50 py-1.5 pr-1.5 pl-3 dark:bg-muted/30',
        unconfirmed && 'border-dashed opacity-60',
        className,
      )}
    >
      <code
        className={cn(
          'min-w-0 flex-1 font-mono text-sm leading-6 wrap-anywhere',
          unconfirmed ? 'text-muted-foreground' : 'text-foreground',
        )}
        aria-label={`${label}: ${text}`}
      >
        {command.map((part, index) =>
          typeof part === 'string' ? (
            <span key={index}>{part}</span>
          ) : (
            <span
              key={index}
              className={cn(
                'font-semibold underline decoration-dotted decoration-1 underline-offset-4',
                !unconfirmed && 'text-sky-700 dark:text-sky-300',
              )}
            >
              {part.example}
            </span>
          ),
        )}
      </code>
      <Button
        type="button"
        variant="outline"
        depth="raised"
        size="icon-sm"
        aria-label={`${label}: კოპირება`}
        title="კოპირება"
        disabled={unconfirmed}
        onClick={() => void copy()}
      >
        {copied ? (
          <IconCheck
            aria-hidden="true"
            className="text-badge-green-foreground"
          />
        ) : (
          <IconCopy aria-hidden="true" />
        )}
      </Button>
    </div>
  )
}
