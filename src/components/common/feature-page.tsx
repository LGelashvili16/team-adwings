import { IconInbox } from '@tabler/icons-react'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '#/components/ui/card'
import type { ReactNode } from 'react'

export type PageContent = { title: string; description?: string }
/** Presentation only: feature pages own their content and eventual data/workflows. */
export function FeaturePage({
  title,
  children,
}: PageContent & { children?: ReactNode }) {
  return (
    <section className="flex min-w-0 flex-col gap-section-gap">
      <h1 className="text-page-title">{title}</h1>
      {children ?? (
        <Card>
          <CardHeader>
            <IconInbox
              className="mb-2 size-6 text-muted-foreground"
              aria-hidden="true"
            />
            <CardTitle>ეს განყოფილება მზადდება</CardTitle>
            <CardDescription>
              ფუნქციები ეტაპობრივად გახდება ხელმისაწვდომი.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <p className="text-sm text-muted-foreground">
              მონაცემების მართვა ჯერ არ არის გააქტიურებული.
            </p>
          </CardContent>
        </Card>
      )}
    </section>
  )
}
