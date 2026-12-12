import type { GuideTopicId } from './guide.schemas'

/** One explained part of a topic: short paragraphs, optional steps and a real-world example. */
export type GuideSection = {
  heading: string
  paragraphs: ReadonlyArray<string>
  /** Points that read as a list. Ordered when they are steps to follow. */
  list?: { ordered: boolean; items: ReadonlyArray<string> }
  example?: string
  /** A caution worth stopping for, such as an action that cannot be undone. */
  caution?: string
}

export type GuideTopic = {
  id: GuideTopicId
  title: string
  summary: string
  sections: ReadonlyArray<GuideSection>
}
