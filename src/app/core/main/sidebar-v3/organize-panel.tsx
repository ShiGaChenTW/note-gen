'use client'

// Fork（almanac ALMNC-20）：v5「知識」頁（後改名「整理」）。把原本左側欄下半部的 Timeline、Canvas、Tags 搬進來，
// 設定放在左側欄的大綱與外掛左側欄視圖也是這裡的分頁；提示詞庫是它自己的頁（分頁切過去）；筆記檔案樹留在側欄 MyVault。
// Fork（almanac ALMNC-119.6）：整理不再是獨立的全頁覆蓋層，改成工作台的第三個分頁（decide-screen.tsx 放這個 panel）。
// 「領域」分頁移到主導覽「知識」頁（knowledge/knowledge-page.tsx，領域總覽的 OpenUI 插槽跟著 DomainDetail 走）。
import { useTranslations } from 'next-intl'
import { PluginViewSurface } from '@/components/plugins/plugin-view-surface'
import { EmptyState } from '@/components/v3/empty-state'
import { resolveKnowledgeTab, useOrganizeTools } from '@/lib/sidebar-v3/knowledge'
import { useEditorOutlineStore } from '@/stores/editor-outline'
import { CanvasActions, CanvasSidebar } from '../canvas/canvas-sidebar'
import { Outline } from '../editor/markdown/outline'
import NoteTagsSidebar from '../note-tags/note-tags-sidebar'
import { TimelineSidebar } from '../timeline/timeline-sidebar'
import { OrganizeTabs } from './section-tabs'
import { useKnowledgeTabs } from './use-knowledge-tabs'

function OutlineTab() {
  const t = useTranslations()
  const outlineEditor = useEditorOutlineStore(state => state.active)
  if (outlineEditor && !outlineEditor.editor.isDestroyed) {
    return <Outline key={outlineEditor.documentKey} editor={outlineEditor.editor} documentKey={outlineEditor.documentKey} isOpen variant="sidebar" />
  }
  return (
    <EmptyState className="px-4 py-4" text={t('editor.outline.sidebarEmpty')} />
  )
}

/** 工作台「整理」分頁的內容：上面是工具分頁，下面是選中的工具。 */
export function OrganizePanel() {
  const t = useTranslations('sidebarV3')
  const tabs = useKnowledgeTabs()
  const tab = resolveKnowledgeTab(useOrganizeTools(state => state.tab), tabs)
  const isPlugin = tabs.find(item => item.id === tab)?.kind === 'plugin'
  return (
    <section aria-label={t('knowledge.title')} className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 justify-center border-b border-line-soft px-4 py-2">
        <OrganizeTabs active={tab} />
      </div>
      {/* data-left-sidebar：在這裡開筆記時沿用「從左側欄開檔就收起覆蓋層」的規則 */}
      <div className="min-h-0 flex-1 overflow-hidden" data-left-sidebar>
        <div className="mx-auto flex h-full max-w-ui-reading flex-col border-x border-line-soft">
          {tab === 'timeline' && <TimelineSidebar />}
          {tab === 'canvases' && (
            <>
              <div className="shrink-0 border-b border-line-soft px-3 py-1"><CanvasActions /></div>
              <div className="min-h-0 flex-1"><CanvasSidebar /></div>
            </>
          )}
          {tab === 'noteTags' && <NoteTagsSidebar />}
          {tab === 'outline' && <OutlineTab />}
          {isPlugin && <div className="h-full overflow-y-auto"><PluginViewSurface key={tab} viewKey={tab} /></div>}
        </div>
      </div>
    </section>
  )
}
