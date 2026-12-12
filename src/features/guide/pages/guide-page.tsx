import { getRouteApi } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { Skeleton } from '#/components/ui/skeleton'
import { guideContent } from '../guide.content'
import { guideQuery } from '../guide.queries'
import { defaultGuideTopic } from '../guide.schemas'
import { GuideTopicArticle } from '../components/guide-topic-article'
import { GuideTopicNav } from '../components/guide-topic-nav'
import { LoadErrorAlert } from '#/components/common/load-error-alert'

const route = getRouteApi('/_authenticated/manage/guide')

export function GuidePage() {
  const { actor } = route.useRouteContext()
  const { topic: requested = defaultGuideTopic } = route.useSearch()
  const query = useQuery(guideQuery(actor.id))
  const topics = query.data?.topics
  const topic =
    topics?.find((item) => item.id === requested) ?? topics?.at(0) ?? null
  return (
    <div className="flex flex-col gap-section-gap">
      <h1 className="text-2xl font-semibold tracking-tight">
        {guideContent.title}
      </h1>
      {query.isPending ? (
        <GuideSkeleton />
      ) : topics && topic ? (
        <div className="grid items-start gap-section-gap md:grid-cols-[14rem_minmax(0,1fr)] lg:grid-cols-[16rem_minmax(0,1fr)]">
          <GuideTopicNav topics={topics} active={topic.id} />
          <GuideTopicArticle key={topic.id} topic={topic} />
        </div>
      ) : (
        <LoadErrorAlert
          onRetry={() => query.refetch()}
          retrying={query.isFetching}
        >
          სახელმძღვანელო ვერ ჩაიტვირთა. განაახლეთ გვერდი და სცადეთ ხელახლა.
        </LoadErrorAlert>
      )}
    </div>
  )
}

function GuideSkeleton() {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="სახელმძღვანელო იტვირთება"
      className="grid items-start gap-section-gap md:grid-cols-[14rem_minmax(0,1fr)] lg:grid-cols-[16rem_minmax(0,1fr)]"
    >
      <Skeleton className="h-10 w-full md:h-96" aria-hidden="true" />
      <div className="flex flex-col gap-group-gap" aria-hidden="true">
        <Skeleton className="h-14 w-full max-w-md" />
        <Skeleton className="h-48 w-full" />
        <Skeleton className="h-48 w-full" />
      </div>
    </div>
  )
}
