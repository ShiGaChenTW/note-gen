// Fork（almanac ALMNC-109）：A2UI 即時頁面的元件目錄（catalog）。外觀與 ALMNC-108 的 OpenUI 元件一致，用 V3 token。
// A2UI 的 web_core 用 zod 3 驗證元件屬性；這裡用同一份 zod 3（zod3 別名，和 web_core 是同一個套件實體），
// 不能用 App 的 zod 4，否則 web_core 認不出 schema 與錯誤型別。
import { Catalog, type ComponentApi } from '@a2ui/web_core'
import { CommonSchemas } from '@a2ui/web_core/v1_0'
import { createComponentImplementation, type ReactComponentImplementation } from '@a2ui/react'
import { z } from 'zod3'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader } from '@/components/ui/card'

export const LIVE_PAGE_CATALOG_ID = 'https://almanac.notes/catalogs/live-pages-a2ui/v1'

export const MAX_TODO_ITEMS = 100

const PageApi = {
  name: 'Page',
  schema: z.object({
    children: CommonSchemas.ChildList.describe('Ids of the cards on the page, top to bottom.'),
  }).strict(),
}

const NumberCardApi = {
  name: 'NumberCard',
  schema: z.object({
    title: CommonSchemas.DynamicString.describe('Card label.'),
    value: CommonSchemas.DynamicNumber.describe('The number. Bind it to a data source, e.g. {"@path": "/projectNotes/count"}.'),
  }).strict(),
}

const TodoListApi = {
  name: 'TodoList',
  schema: z.object({
    title: CommonSchemas.DynamicString.describe('Card label.'),
    items: CommonSchemas.DynamicStringList.describe('Unfinished task titles. Bind it to a data source, e.g. {"@path": "/openTasks/items"}.'),
  }).strict(),
}

const QuestionCardApi = {
  name: 'QuestionCard',
  schema: z.object({
    question: CommonSchemas.DynamicString.describe('The question.'),
    choices: z.array(z.string().min(1).max(160)).length(3).describe('Exactly three answer labels.'),
    value: CommonSchemas.DynamicString.describe('Where the chosen label is stored in the page data, e.g. {"@path": "/answers/q1"}.'),
    action: CommonSchemas.Action.optional().describe('Optional event sent after a choice, e.g. {"event": {"name": "answer"}}.'),
  }).strict(),
}

const Page = createComponentImplementation(PageApi, ({ props, buildChild }) => {
  const children = Array.isArray(props.children) ? props.children : []
  return (
    <div className="grid gap-3">
      {children.map((child, index) => (
        <div key={index} className="min-w-0">
          {typeof child === 'string' ? buildChild(child) : buildChild(child.id, child.basePath)}
        </div>
      ))}
    </div>
  )
})

const NumberCard = createComponentImplementation(NumberCardApi, ({ props }) => (
  <Card className="bg-surface text-ink">
    <CardHeader className="font-medium text-muted-ink">{props.title}</CardHeader>
    <CardContent className="text-3xl font-semibold tabular-nums">{typeof props.value === 'number' ? props.value : '—'}</CardContent>
  </Card>
))

const TodoList = createComponentImplementation(TodoListApi, ({ props }) => {
  const items = Array.isArray(props.items) ? props.items.slice(0, MAX_TODO_ITEMS) : []
  return (
    <Card className="bg-surface text-ink">
      <CardHeader className="font-medium">{props.title}</CardHeader>
      <CardContent>
        <ul aria-label={props.title} className="list-disc space-y-1 pl-5 wrap-break-word">
          {items.map((item, index) => <li key={index}>{item}</li>)}
        </ul>
      </CardContent>
    </Card>
  )
})

const QuestionCard = createComponentImplementation(QuestionCardApi, ({ props }) => (
  <Card className="bg-surface text-ink">
    <CardHeader className="font-medium">{props.question}</CardHeader>
    <CardContent>
      <div role="group" aria-label={props.question} className="flex flex-wrap gap-2">
        {props.choices?.map(label => {
          const selected = props.value === label
          return (
            <Button key={label} type="button" size="sm" variant={selected ? 'default' : 'outline'} aria-pressed={selected}
              onClick={() => {
                props.setValue(label)
                props.action?.()
              }}>
              {label}
            </Button>
          )
        })}
      </div>
    </CardContent>
  </Card>
))

export const LIVE_PAGE_COMPONENTS = ['Page', 'NumberCard', 'TodoList', 'QuestionCard'] as const

// @a2ui/react 的型別宣告 import 'zod'，pnpm 會把它的 zod peer 接到 App 的 zod 4，
// 於是 ReactComponentImplementation 的 schema 型別和 web_core（zod 3）的 ComponentApi 對不上。
// 執行期是同一份 zod 3 schema（見檔頭），只有型別要在這裡轉一次。
const components: ReactComponentImplementation[] = [Page, NumberCard, TodoList, QuestionCard]
export const liveA2uiCatalog = new Catalog<ComponentApi>(
  LIVE_PAGE_CATALOG_ID,
  '1.0',
  components as unknown as ComponentApi[],
  [],
)
