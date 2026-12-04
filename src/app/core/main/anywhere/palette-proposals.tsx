'use client'

// Fork（almanac ALMNC-122.7）：⌘K 面板的「待審提案」資料、夥伴清單與兩個動作（跳到工作台那張提案、把查詢交給夥伴）。
// 提案清單沿用工作台的投影（useReviewData，和側欄、工作台的數字同一份）；交給夥伴沿用背景任務入口 enqueueAgentTask，
// 夥伴的草稿完成後照常變成工作台的提案，不另寫 AI 呼叫。
import { useEffect, useMemo, useState } from 'react'
import { listAgentSettings } from '@/db/agents'
import type { AgentSettings } from '@/lib/agents/settings'
import type { WorkbenchCard } from '@/lib/workbench/cards'
import { useReviewData } from '@/lib/workbench/use-workbench'
import { buildAgentRows, type AgentRow } from '@/lib/sidebar-v3/nav'
import { openV3Page } from '@/lib/sidebar-v3/open-page'
import useWorkbenchStore from '@/stores/workbench'

/** 只在面板打開時掛上：把工作台看得到的提案（不含先放著的）回報給面板。 */
export function PaletteProposalFeed({ onCards }: { onCards: (cards: WorkbenchCard[]) => void }) {
  const { visible } = useReviewData()
  useEffect(() => {
    onCards(visible.filter(card => card.group === 'proposal'))
  }, [visible, onCards])
  return null
}

/** 面板打開時讀一次啟用中的夥伴（指揮官、秘書、研究員、專家的順序）；瀏覽器預覽讀 window.__almanacAgentsDemo。 */
export function usePalettePartners(open: boolean): AgentRow[] {
  const [partners, setPartners] = useState<AgentSettings[]>([])
  useEffect(() => {
    if (!open) return
    let active = true
    listAgentSettings()
      .then(rows => { if (active) setPartners(rows) })
      .catch(() => undefined)
    return () => { active = false }
  }, [open])
  const demo = process.env.NODE_ENV !== 'production' && typeof window !== 'undefined'
    ? (window as unknown as { __almanacAgentsDemo?: AgentSettings[] }).__almanacAgentsDemo : undefined
  return useMemo(() => buildAgentRows(demo ?? partners, []).filter(partner => partner.enabled), [demo, partners])
}

/** 打開工作台的審核分頁；給了提案鍵就把游標停在那張提案並展開。 */
export function openProposalCard(key?: string): void {
  openV3Page('workbench')
  const store = useWorkbenchStore.getState()
  store.setTab('review')
  if (!key) return
  store.setFilter('all')
  store.setCursor(key)
  store.setExpanded(key)
}

/** 把查詢交給夥伴：排一個背景任務，夥伴存下的草稿會變成工作台的提案。 */
export async function handOffToPartner(partnerId: string, text: string): Promise<void> {
  const { enqueueAgentTask } = await import('@/lib/agents')
  await enqueueAgentTask({ agentId: partnerId, prompt: text, title: text })
}
