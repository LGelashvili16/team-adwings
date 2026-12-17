import { useId } from 'react'
import { IconAlertTriangle, IconBulb } from '@tabler/icons-react'
import { Alert, AlertDescription, AlertTitle } from '#/components/ui/alert'
import { Card, CardContent, CardHeader } from '#/components/ui/card'
import type { GuideSection, GuideTopic } from '../guide.types'
import { GuideCommandBlock } from './guide-command'
import { GuideTopicShortcut } from './guide-topic-shortcut'
import { guideTopicIcons } from './guide-topic-nav'

export function GuideTopicArticle({ topic }: { topic: GuideTopic }) {
  const titleId = useId()
  const Icon = guideTopicIcons[topic.id]
  return (
    <article
      aria-labelledby={titleId}
      className="@container/guide flex min-w-0 flex-col gap-group-gap"
    >
      {/* The sidebar and topic panel take a varying share of the screen, so the header follows
          the article's own width rather than the viewport. */}
      <header className="flex flex-col gap-3 @2xl/guide:flex-row @2xl/guide:items-start @2xl/guide:justify-between">
        <div className="flex min-w-0 flex-1 items-start gap-3">
          <span
            className="flex size-10 shrink-0 items-center justify-center rounded-xl border bg-card text-primary shadow-card"
            aria-hidden="true"
          >
            <Icon className="size-5" />
          </span>
          <div className="flex min-w-0 flex-col gap-1">
            <h2
              id={titleId}
              className="text-xl font-semibold tracking-tight text-balance"
            >
              {topic.title}
            </h2>
            <p className="text-sm text-muted-foreground">{topic.summary}</p>
          </div>
        </div>
        <GuideTopicShortcut topic={topic.id} />
      </header>
      {topic.sections.map((section) => (
        <GuideSectionCard key={section.heading} section={section} />
      ))}
    </article>
  )
}

function GuideSectionCard({ section }: { section: GuideSection }) {
  const headingId = useId()
  const List = section.list?.ordered ? 'ol' : 'ul'
  return (
    <Card role="region" aria-labelledby={headingId}>
      <CardHeader>
        <h3 id={headingId} className="text-card-title">
          {section.heading}
        </h3>
      </CardHeader>
      {/* Prose keeps a readable measure; command boxes may use the card's full width. */}
      <CardContent className="flex flex-col gap-3 text-sm leading-relaxed">
        {section.paragraphs.map((paragraph) => (
          <p key={paragraph} className="max-w-prose">
            {paragraph}
          </p>
        ))}
        {section.list ? (
          <List
            className={
              section.list.ordered
                ? 'flex max-w-prose list-decimal flex-col gap-1.5 pl-5 marker:font-medium marker:text-muted-foreground'
                : 'flex max-w-prose list-disc flex-col gap-1.5 pl-5 marker:text-muted-foreground'
            }
          >
            {section.list.items.map((item) => (
              <li key={item} className="pl-1">
                {item}
              </li>
            ))}
          </List>
        ) : null}
        {section.commands?.length ? (
          <div className="flex min-w-0 flex-col gap-4 py-1">
            {section.commands.map((command) => (
              <GuideCommandBlock key={command.title} command={command} />
            ))}
          </div>
        ) : null}
        {section.example ? (
          <Alert variant="info" role="note" className="max-w-prose">
            <IconBulb aria-hidden="true" />
            <AlertTitle>რეალური მაგალითი</AlertTitle>
            <AlertDescription className="leading-relaxed">
              {section.example}
            </AlertDescription>
          </Alert>
        ) : null}
        {section.caution ? (
          <Alert variant="warning" role="note" className="max-w-prose">
            <IconAlertTriangle aria-hidden="true" />
            <AlertTitle>მნიშვნელოვანია</AlertTitle>
            <AlertDescription className="leading-relaxed">
              {section.caution}
            </AlertDescription>
          </Alert>
        ) : null}
      </CardContent>
    </Card>
  )
}
