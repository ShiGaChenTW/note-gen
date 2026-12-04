'use client'

// Fork（almanac ALMNC-122.12）：主視窗接提案視窗送來的「接受／略過」。
// 用主視窗工作台現在的提案清單找回那張提案（已經處理掉就回 gone），照工作台同一套動作執行、記進復原堆疊（Z 可以復原），
// 再把結果送回提案視窗。也接其他視窗轉來的「叫夥伴跑一輪」。只掛在主視窗（ForkServices）。
import { useEffect, useRef } from 'react'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'
import { useDecisions } from '@/lib/decide/use-decisions'
import { proposalCard, type WorkbenchCard } from '@/lib/workbench/cards'
import { acceptCard, dropCard, kickCommander } from '@/lib/workbench/actions'
import { MAIN_WINDOW_KICK_COMMANDER } from '@/lib/window-role'
import {
  createDecideHandler, isDecideRequest, PROPOSAL_WINDOW_DECIDE, PROPOSAL_WINDOW_DECIDED,
} from '@/lib/proposal-window-protocol'
import { checkIsTauri } from '@/lib/check'
import useWorkbenchStore from '@/stores/workbench'
import { useUndo } from './use-card-actions'

export function ProposalWindowBridge() {
  const t = useTranslations('workbench.toast')
  const decisions = useDecisions()
  const decisionsRef = useRef(decisions)
  decisionsRef.current = decisions
  const undo = useUndo()
  const undoRef = useRef(undo)
  undoRef.current = undo
  const tRef = useRef(t)
  tRef.current = t

  useEffect(() => {
    if (!checkIsTauri()) return
    let disposed = false
    let unlisten: (() => void) | undefined
    const handle = createDecideHandler({
      find: (key) => {
        const item = decisionsRef.current.find(entry => entry.key === key)
        return item ? proposalCard(item, Date.now()) : null
      },
      accept: acceptCard,
      drop: dropCard,
      record: (card: WorkbenchCard, action, undoFn) => {
        const message = tRef.current(action === 'accept' ? 'accepted' : 'dropped', { title: card.title })
        useWorkbenchStore.getState().pushUndo({ message, undo: undoFn, cardKey: card.key })
        toast(message, { action: { label: `${tRef.current('undo')} Z`, onClick: () => void undoRef.current() } })
      },
    })
    void import('@tauri-apps/api/event').then(async ({ listen, emitTo }) => {
      const stopDecide = await listen<unknown>(PROPOSAL_WINDOW_DECIDE, (event) => {
        if (!isDecideRequest(event.payload)) return
        void handle(event.payload).then(reply => emitTo(reply.label, PROPOSAL_WINDOW_DECIDED, reply))
          .catch(error => console.error('[proposal-window] reply failed:', error))
      })
      // 其他視窗轉來的「叫夥伴跑一輪」（workbench/actions.ts 的 kickCommander）：在主視窗照原本的規則跑。
      const stopKick = await listen<{ manual?: unknown }>(MAIN_WINDOW_KICK_COMMANDER, (event) => {
        void kickCommander({ manual: event.payload?.manual === true })
      })
      const stop = () => { stopDecide(); stopKick() }
      if (disposed) stop()
      else unlisten = stop
    }).catch(error => console.debug('[proposal-window] bridge unavailable', error))
    return () => {
      disposed = true
      unlisten?.()
    }
  }, [])

  return null
}
