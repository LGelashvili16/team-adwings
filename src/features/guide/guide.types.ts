import type { Permission } from '#/lib/authorization/permissions'
import type { GuideTopicId } from './guide.schemas'

/** Where a command is typed: the project folder on the administrator's computer, or the VPS as one of its users. */
export type GuideCommandPlace = 'computer' | 'vps-login' | 'vps-deploy'

/** One command to copy exactly, with where to run it and what a correct run shows. */
export type GuideCommand = {
  /** Short Georgian name of the step, also the copy button's accessible name. */
  title: string
  place: GuideCommandPlace
  /** The command text, possibly several lines; shown and copied unchanged. */
  text: string
  /** What a correct run prints or shows, in Georgian. */
  expect?: string
}

/** One explained part of a topic: short paragraphs, optional steps and a real-world example. */
export type GuideSection = {
  heading: string
  paragraphs: ReadonlyArray<string>
  /** Points that read as a list. Ordered when they are steps to follow. */
  list?: { ordered: boolean; items: ReadonlyArray<string> }
  /** Commands to run in order, after the paragraphs and the list. */
  commands?: ReadonlyArray<GuideCommand>
  example?: string
  /** A caution worth stopping for, such as an action that cannot be undone. */
  caution?: string
}

export type GuideTopic = {
  id: GuideTopicId
  title: string
  summary: string
  /**
   * Extra permission needed besides guide.read; the guide server function leaves the topic out
   * for anyone without it, so its text never reaches their browser.
   */
  permission?: Permission
  sections: ReadonlyArray<GuideSection>
}
