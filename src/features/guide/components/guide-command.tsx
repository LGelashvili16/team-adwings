import { useRef, useState } from 'react'
import { IconCheck, IconCopy } from '@tabler/icons-react'
import { toast } from 'sonner'
import { Badge } from '#/components/ui/badge'
import { Button } from '#/components/ui/button'
import type { GuideCommand, GuideCommandPlace } from '../guide.types'

const places: Record<
  GuideCommandPlace,
  { label: string; variant: 'blue' | 'secondary' | 'green' }
> = {
  computer: { label: 'კომპიუტერი · PowerShell', variant: 'blue' },
  'vps-login': { label: 'VPS · lado', variant: 'secondary' },
  'vps-deploy': { label: 'VPS · team-adwings-deploy', variant: 'green' },
}

/**
 * A command to copy exactly: where to run it, the text in a scrollable monospace box with a copy
 * button, and what a correct run shows. Long lines scroll instead of wrapping, so a copied
 * command is never broken by the layout.
 */
export function GuideCommandBlock({ command }: { command: GuideCommand }) {
  const [copied, setCopied] = useState(false)
  const timer = useRef<number | undefined>(undefined)
  const place = places[command.place]

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(command.text)
      toast.success('ბრძანება დაკოპირდა.')
      setCopied(true)
      window.clearTimeout(timer.current)
      timer.current = window.setTimeout(() => setCopied(false), 1800)
    } catch {
      toast.error('კოპირება ვერ მოხერხდა.')
    }
  }

  return (
    <figure className="flex min-w-0 flex-col gap-1.5">
      <figcaption className="flex flex-wrap items-center gap-2">
        <span className="font-medium text-foreground">{command.title}</span>
        <Badge variant={place.variant}>{place.label}</Badge>
      </figcaption>
      <div className="flex min-w-0 items-start gap-2 rounded-xl border border-border/70 bg-muted/50 py-1.5 pr-1.5 pl-3 dark:bg-muted/30">
        <pre className="min-w-0 flex-1 overflow-x-auto py-1 font-mono text-xs leading-5 text-foreground">
          <code>{command.text}</code>
        </pre>
        <Button
          type="button"
          variant="outline"
          depth="raised"
          size="icon-sm"
          aria-label={`${command.title}: კოპირება`}
          title="კოპირება"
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
      {command.expect ? (
        <p className="text-xs text-muted-foreground">
          მოსალოდნელი შედეგი: {command.expect}
        </p>
      ) : null}
    </figure>
  )
}
