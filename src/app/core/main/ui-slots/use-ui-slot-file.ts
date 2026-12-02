'use client'

// Fork（almanac ALMNC-110.3）：插槽內容檔的讀取、復原上一版、回到預設（從 110.1／110.2 的 ui-slot-view 抽出來），
// 區塊（ui-slot-view）與領域頁整頁（domain-page-view）共用。沒有檔案用登記表的預設內容；
// 內容檔改了（夥伴套用、復原、回到預設）透過 useUiSlotStore 的 revisions 重新讀檔。
import { useEffect, useMemo, useState } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import { toast } from 'sonner'
import type { LinkKind } from '@/lib/live-pages/links'
import { createLivePageQueries } from '@/lib/live-pages/vault'
import { createUiSlotFiles, UiSlotFileError, type UiSlotStatus } from '@/lib/ui-slots/files'
import { validateUiSlotSource } from '@/lib/ui-slots/programs'
import { findUiSlot } from '@/lib/ui-slots/registry'
import { getWorkspaceAbsolutePath } from '@/lib/workspace'
import useArticleStore from '@/stores/article'
import useSettingStore from '@/stores/setting'
import { useUiSlotStore } from '@/stores/ui-slots'

export type SlotState =
  | { kind: 'loading' }
  | { kind: 'ready', source: string, root: string | null, status: UiSlotStatus }
  | { kind: 'broken', detail: string, root: string, status: UiSlotStatus }

/** 插槽裡的連結：筆記交給編輯器開啟，https 交給系統瀏覽器。 */
export async function openSlotLink(target: string, kind: LinkKind) {
  if (kind === 'url') {
    const { openUrl } = await import('@tauri-apps/plugin-opener')
    await openUrl(target)
  } else {
    await useArticleStore.getState().setActiveFilePath(target)
  }
}

export function useUiSlotFile(id: string) {
  const t = useTranslations('uiSlots')
  const locale = useLocale()
  const workspacePath = useSettingStore(state => state.workspacePath)
  const [state, setState] = useState<SlotState>({ kind: 'loading' })
  const [version, setVersion] = useState(0)
  const revision = useUiSlotStore(store => store.revisions[id] ?? 0)
  const bump = useUiSlotStore(store => store.bump)
  const [busy, setBusy] = useState(false)
  const root = state.kind === 'loading' ? null : state.root
  const queries = useMemo(() => root ? createLivePageQueries(root) : undefined, [root])

  useEffect(() => {
    const slot = findUiSlot(id)
    if (!slot) return
    let active = true
    setState({ kind: 'loading' })
    void (async () => {
      let workspace: string | null = null
      try {
        workspace = await getWorkspaceAbsolutePath()
      } catch {
        // 拿不到筆記庫就只能顯示預設內容。
      }
      if (!workspace) {
        if (active) setState({ kind: 'ready', source: slot.defaultSource(locale), root: null, status: { custom: false, history: 0 } })
        return
      }
      const files = createUiSlotFiles(workspace)
      const status = await files.status(id).catch(() => ({ custom: true, history: 0 }))
      try {
        const source = await files.read(id)
        if (active) setState({ kind: 'ready', source: source ?? slot.defaultSource(locale), root: workspace, status })
      } catch (error) {
        if (active) setState({ kind: 'broken', detail: error instanceof UiSlotFileError ? error.message : 'unreadable', root: workspace, status: { ...status, custom: true } })
      }
    })()
    return () => { active = false }
  }, [id, locale, workspacePath, version, revision])

  async function change(action: 'reset' | 'reset-broken' | 'undo') {
    if (!root) return
    setBusy(true)
    try {
      const files = createUiSlotFiles(root)
      if (action === 'undo') await files.undo(id)
      else await files.reset(id, { broken: action === 'reset-broken' })
      setVersion(previous => previous + 1)
      bump(id)
    } catch {
      toast.error(t(action === 'undo' ? 'undoFailed' : 'resetFailed'))
    } finally {
      setBusy(false)
    }
  }

  const status = state.kind === 'loading' ? null : state.status
  return {
    state,
    root,
    queries,
    busy,
    /** 重新畫（換掉 error boundary）的 key 要跟著變。 */
    version,
    /** 筆記庫裡有這一塊的自訂內容（不是預設內容）。 */
    custom: Boolean(status?.custom),
    canUndo: Boolean(root && status && status.history > 0),
    // 內容畫不出來時錯誤訊息裡已經有「回到預設」，平常的按鈕就不再放一個。
    canReset: Boolean(root && status?.custom && state.kind === 'ready' && !validateUiSlotSource(id, state.source)),
    reset: (broken = false) => change(broken ? 'reset-broken' : 'reset'),
    undo: () => change('undo'),
  }
}
