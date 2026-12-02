'use client'

import { useUiV3 } from '@/lib/fork-ui'
import { useMainPageOverlay } from '@/lib/sidebar-v3/main-page-overlay'
import { JournalPage } from '../journal/journal-page'
import { KnowledgePage } from '../knowledge/knowledge-page'
import { TodosPage } from '../todos/todos-page'

export function MainPageScreen() {
  const v3 = useUiV3()
  const page = useMainPageOverlay(state => state.page)
  if (!v3) return null

  switch (page) {
    case 'journal': return <JournalPage />
    case 'todos': return <TodosPage />
    case 'knowledge': return <KnowledgePage />
    default: return null
  }
}
