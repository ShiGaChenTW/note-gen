import { createContext, useContext } from 'react'
import { createLibrary, defineAction, defineComponent, useIsStreaming, useTriggerAction } from './openui-local'
import { z } from 'zod/v4'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader } from '@/components/ui/card'
import { linkKind } from './links'

const title = z.string().min(1).max(160)

export const selectionParams = z.object({
  card: z.string(),
  choice: z.number().int().min(0).max(2),
})
const selectOption = defineAction({
  name: 'SelectOption',
  description: 'Internal action automatically emitted by QuestionCard buttons.',
  params: selectionParams,
})
export const SelectionContext = createContext<ReadonlyMap<string, number>>(new Map())

// Fork（almanac ALMNC-110.1）：可自訂區塊要用的段落與連結清單。連結只發出 OpenLink 動作，由畫面決定怎麼開（見 links.ts）。
export const openLinkParams = z.object({ target: z.string().min(1).max(512) })
const openLink = defineAction({
  name: 'OpenLink',
  description: 'Internal action automatically emitted by Link items.',
  params: openLinkParams,
})

const NumberCard = defineComponent({
  name: 'NumberCard',
  description: 'A labelled number, optionally from a Query.',
  props: z.object({ title, value: z.number() }),
  component: ({ props }) => (
    <Card className="bg-surface text-ink">
      <CardHeader className="font-medium text-muted-ink">{props.title}</CardHeader>
      <CardContent className="text-3xl font-semibold tabular-nums">{props.value}</CardContent>
    </Card>
  ),
})

const TodoList = defineComponent({
  name: 'TodoList',
  description: 'A read-only list of unfinished task titles.',
  props: z.object({ title, items: z.array(z.string()).max(100) }),
  component: ({ props }) => (
    <Card className="bg-surface text-ink">
      <CardHeader className="font-medium">{props.title}</CardHeader>
      <CardContent>
        <ul className="list-disc space-y-1 pl-5 wrap-break-word">
          {props.items?.map((item, index) => <li key={index}>{item}</li>)}
        </ul>
      </CardContent>
    </Card>
  ),
})

const QuestionCard = defineComponent({
  name: 'QuestionCard',
  description: 'A question with exactly three choices. Selection is local to the open page.',
  props: z.object({ title, choices: z.array(title).length(3) }),
  component: function RenderQuestionCard({ props, statementId }) {
    const card = statementId ?? ''
    const selected = useContext(SelectionContext).get(card)
    const trigger = useTriggerAction()
    const streaming = useIsStreaming()
    return (
      <Card className="bg-surface text-ink">
        <CardHeader className="font-medium">{props.title}</CardHeader>
        <CardContent>
          <div role="group" aria-label={props.title} className="flex flex-wrap gap-2">
            {props.choices?.map((label, choice) => (
              <Button key={choice} type="button" disabled={streaming} size="sm"
                variant={selected === choice ? 'default' : 'outline'} aria-pressed={selected === choice}
                onClick={() => void trigger('', undefined, {
                  steps: [{ type: 'custom_action', name: selectOption.name, params: { card, choice } }],
                })}>
                {label}
              </Button>
            ))}
          </div>
        </CardContent>
      </Card>
    )
  },
})

const Paragraph = defineComponent({
  name: 'Paragraph',
  description: 'A paragraph of plain text.',
  props: z.object({ text: z.string().min(1).max(2000) }),
  component: ({ props }) => (
    <p className="text-sm leading-6 whitespace-pre-line text-ink wrap-break-word">{props.text}</p>
  ),
})

const Link = defineComponent({
  name: 'Link',
  description: 'One item of a LinkList. target is a vault-relative Markdown note path such as "Reading/Today.md", or an https:// URL.',
  props: z.object({ label: title, target: openLinkParams.shape.target }),
  component: function RenderLink({ props }) {
    const trigger = useTriggerAction()
    const kind = props.target ? linkKind(props.target) : null
    if (!kind) return <li className="text-muted-ink">{props.label}</li>
    return (
      <li>
        <a href={kind === 'url' ? props.target : '#'} className="text-ink underline underline-offset-2 outline-none hover:text-muted-ink focus-visible:ring-1 focus-visible:ring-ring/65"
          onClick={event => {
            event.preventDefault()
            void trigger('', undefined, {
              steps: [{ type: 'custom_action', name: openLink.name, params: { target: props.target } }],
            })
          }}>
          {props.label}
        </a>
      </li>
    )
  },
})

const LinkList = defineComponent({
  name: 'LinkList',
  description: 'A titled list of Link items.',
  props: z.object({ title, links: z.array(Link.ref).max(20) }),
  component: ({ props, renderNode }) => (
    <Card className="bg-surface text-ink">
      <CardHeader className="font-medium">{props.title}</CardHeader>
      <CardContent>
        <ul aria-label={props.title} className="list-disc space-y-1 pl-5 wrap-break-word">{renderNode(props.links)}</ul>
      </CardContent>
    </Card>
  ),
})

const Page = defineComponent({
  name: 'Page',
  description: 'Root layout for a list of cards.',
  props: z.object({ cards: z.array(z.union([NumberCard.ref, TodoList.ref, QuestionCard.ref, Paragraph.ref, LinkList.ref])).max(16) }),
  component: ({ props, renderNode }) => <div className="grid gap-3">{renderNode(props.cards)}</div>,
})

// Fork（almanac ALMNC-110.3）：領域頁整頁（lib/ui-slots/domain-page-library.tsx）也能加這幾種卡片，連結一樣只發 OpenLink。
export const livePageCards = { NumberCard, TodoList, Paragraph, LinkList, Link, openLink } as const

export const livePageLibrary = createLibrary({
  root: Page.name,
  components: [Page, NumberCard, TodoList, QuestionCard, Paragraph, LinkList, Link],
  actions: [selectOption, openLink],
})
