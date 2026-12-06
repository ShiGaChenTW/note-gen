'use client'

import { useMainPageOverlay } from '@/lib/sidebar-v3/main-page-overlay'
import { KnowledgePage } from '../knowledge/knowledge-page'
import { TodosPage } from '../todos/todos-page'

export function MainPageScreen() {
  const page = useMainPageOverlay(state => state.page)

  switch (page) {
    // ALMNC-119.3：日誌頁不蓋住編輯器，是編輯器左邊的一欄（page.tsx 的 JournalPanel）
    case 'journal': return null
    case 'todos': return <TodosPage />
    case 'knowledge': return <KnowledgePage />
    default: return null
  }
}
