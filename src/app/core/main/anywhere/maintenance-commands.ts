// Fork（almanac ALMNC-111.3）：V3 的維護入口（取代 classic 首頁任務卡與今日頁「重新掃描」）。
// 指令面板與狀態列共用：打開背景任務清單（任務抽屜，可續跑沒做完的任務）、重新掃描筆記庫索引。
import { toast } from 'sonner'
import { useAgentTaskStore } from '@/lib/agent-tasks'
import useVaultIndexStore from '@/stores/vault-index'

/** 打開背景任務清單（agent-tasks-sheet，掛在 fork-services）。 */
export function openBackgroundTasks() {
  useAgentTaskStore.getState().openSheet(null)
}

export interface RescanMessages {
  scanning: string
  done: (files: number) => string
  failed: string
  unavailable: string
}

/**
 * 重新掃描筆記庫索引：掃描中顯示一則載入中的 toast，完成後原地換成結果。
 * 索引服務還沒啟動（沒開筆記庫）時直接提示；rescan 失敗不會丟錯，看 store 的 status。
 */
export async function rescanVaultIndex(messages: RescanMessages): Promise<'done' | 'failed' | 'unavailable'> {
  const rescan = useVaultIndexStore.getState().rescan
  if (!rescan) {
    toast.error(messages.unavailable)
    return 'unavailable'
  }
  const id = toast.loading(messages.scanning)
  let thrown: unknown = null
  try {
    await rescan()
  } catch (error) {
    thrown = error ?? new Error('rescan failed')
  }
  const state = useVaultIndexStore.getState()
  if (thrown || state.status === 'error') {
    const description = state.error ?? (thrown instanceof Error ? thrown.message : undefined)
    toast.error(messages.failed, { id, description })
    return 'failed'
  }
  toast.success(messages.done(state.lastScan?.files ?? state.notes.size), { id })
  return 'done'
}
