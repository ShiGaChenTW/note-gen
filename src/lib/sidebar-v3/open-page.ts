import { isUiV3 } from '@/lib/fork-ui'
import { useWeekOverlay } from '@/lib/week/overlay'
import useDecideStore from '@/stores/decide'
import useHomeStore from '@/stores/home'
import useThreadsStore from '@/stores/threads'
import { useKnowledgeOverlay } from './knowledge'
import { useMainPageOverlay } from './main-page-overlay'
import { resolveV3Page } from './routes'

export function openV3Page(id: string) {
  if (!isUiV3()) return
  const page = resolveV3Page(id)

  switch (page) {
    case 'overview': useHomeStore.getState().show(); break
    case 'workbench': useDecideStore.getState().show(); break
    case 'calendar': useWeekOverlay.getState().show(); break
    case 'threads': useThreadsStore.getState().show(); break
    case 'organize': useKnowledgeOverlay.getState().show(); break
    case 'journal':
    case 'todos':
    case 'knowledge':
      useMainPageOverlay.getState().show(page)
  }
}
