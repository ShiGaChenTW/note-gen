'use client'

// Fork（#32）：本週足跡。ActivityTracker 一直在背景記錄（Classic 的足跡卡已移除，ALMNC-111.9）。
import { useEffect, useRef } from 'react'
import { diffSnapshots } from '@/lib/home/activity'
import useArticleStore from '@/stores/article'
import useHomeActivityStore from '@/stores/home-activity'
import useVaultIndexStore from '@/stores/vault-index'

/** 比對索引快照記下寫下／修改；打開筆記記下重讀。 */
export function ActivityTracker() {
  const load = useHomeActivityStore(state => state.load)
  const loaded = useHomeActivityStore(state => state.loaded)
  const notes = useVaultIndexStore(state => state.notes)
  const status = useVaultIndexStore(state => state.status)
  const activeFilePath = useArticleStore(state => state.activeFilePath)
  const snapshot = useRef<Map<string, number> | null>(null)

  useEffect(() => { void load() }, [load])

  useEffect(() => {
    if (!loaded || status !== 'ready') return
    const next = new Map([...notes.values()].map(note => [note.path, note.mtime]))
    const { created, modified } = diffSnapshots(snapshot.current, next)
    snapshot.current = next
    const { record } = useHomeActivityStore.getState()
    record('created', created)
    record('modified', modified)
  }, [notes, status, loaded])

  useEffect(() => {
    if (!loaded || !activeFilePath || !notes.has(activeFilePath)) return
    useHomeActivityStore.getState().record('reread', [activeFilePath])
    // 只在切換檔案時記一次
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeFilePath, loaded])

  return null
}
