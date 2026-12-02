'use client'

import { useUiV3 } from '@/lib/fork-ui'
import { useMainPageOverlay } from '@/lib/sidebar-v3/main-page-overlay'
import { KnowledgePage } from '../knowledge/knowledge-page'
import { TodosPage } from '../todos/todos-page'

export function MainPageScreen() {
  const v3 = useUiV3()
  const page = useMainPageOverlay(state => state.page)
  if (!v3) return null

  switch (page) {
    // ALMNC-119.3：日誌頁不蓋住編輯器，是編輯器左邊的一欄（page.tsx 的 JournalPanel）
    case 'journal': return null
    case 'todos': return <TodosPage />
    case 'knowledge': return <KnowledgePage />
    default: return null
  }
}
