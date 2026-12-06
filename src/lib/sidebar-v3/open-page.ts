import { useWeekOverlay } from '@/lib/week/overlay'
import useDecideStore from '@/stores/decide'
import useHomeStore from '@/stores/home'
import useThreadsStore from '@/stores/threads'
import { useOrganizeTools } from './knowledge'
import { useMainPageOverlay } from './main-page-overlay'
import { resolveV3Page } from './routes'

export function openV3Page(id: string) {
  const page = resolveV3Page(id)

  switch (page) {
    case 'overview': useHomeStore.getState().show(); break
    case 'workbench': useDecideStore.getState().show(); break
    case 'calendar': useWeekOverlay.getState().show(); break
    case 'threads': useThreadsStore.getState().show(); break
    case 'organize': useOrganizeTools.getState().show(); break
    case 'journal':
    case 'todos':
    case 'knowledge':
      useMainPageOverlay.getState().show(page)
  }
}
