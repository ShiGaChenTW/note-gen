import { useUiV3 } from '@/lib/fork-ui'
import useCollectStore from '@/stores/collect'
import useDecideStore from '@/stores/decide'
import useHomeStore from '@/stores/home'
import useInboxStore from '@/stores/inbox'
import usePromptLibraryStore from '@/stores/prompt-library'
import { useResearchMapStore } from '@/stores/research-map'
import useThreadsStore from '@/stores/threads'
import { useKnowledgeOverlay } from '@/lib/sidebar-v3/knowledge'
import { useMainPageOverlay } from '@/lib/sidebar-v3/main-page-overlay'
import { useWeekOverlay } from '@/lib/week/overlay'

export function usePageVisibility() {
  const home = useHomeStore(state => state.visible)
  const decide = useDecideStore(state => state.visible)
  const collect = useCollectStore(state => state.visible)
  const inbox = useInboxStore(state => state.visible)
  const threads = useThreadsStore(state => state.visible)
  const week = useWeekOverlay(state => state.visible)
  const knowledge = useKnowledgeOverlay(state => state.visible)
  const promptLibrary = usePromptLibraryStore(state => state.visible)
  const researchMap = useResearchMapStore(state => state.visible)
  const mainPage = useMainPageOverlay(state => state.page)
  return { home, decide, collect, inbox, threads, week, knowledge, promptLibrary, researchMap, mainPage }
}

export function useWorkspaceCovered() {
  const isV3 = useUiV3()
  const pages = usePageVisibility()
  const homeLoaded = useHomeStore(state => state.loaded)
  return isV3 && ((pages.home && homeLoaded) || pages.decide || pages.collect
    || pages.inbox || pages.threads || pages.week || pages.knowledge || pages.promptLibrary || pages.researchMap
    // ALMNC-119.3：日誌頁是編輯器旁的清單欄，編輯器照常可用
    || (pages.mainPage !== null && pages.mainPage !== 'journal'))
}
