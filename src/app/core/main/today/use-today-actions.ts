'use client'

// Fork (D2–D8): the Today page's write-backs. Every write shows a toast with Undo;
// `busy` holds the keys of the writes in flight so their controls can be disabled;
// writes to different tasks can overlap without clearing each other's state.
import { useCallback, useRef, useState } from 'react'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'
import type { FocusSlot, StampKind } from '@/lib/daily/daily-note'
import type { TaskRef } from '@/lib/vault-index/index-core'
import {
  carryYesterdayTasks,
  quickAddTask,
  rescheduleTask,
  scheduleTask,
  setTaskChecked,
  setTodayFocus,
  stampToday,
  StaleTaskError,
  undoWrites,
  type WriteRecord,
} from '@/lib/today/today-actions'
import useArticleStore from '@/stores/article'

export function taskDragKey(task: Pick<TaskRef, 'path' | 'line'>): string {
  return `${task.path}\n${task.line}`
}

export function sourceName(path: string): string {
  return path.split('/').pop()?.replace(/\.md$/i, '') ?? path
}

export function useTodayActions({ now, tasks }: { now: Date, tasks: readonly TaskRef[] }) {
  const t = useTranslations('today')
  const [busy, setBusy] = useState<ReadonlySet<string>>(() => new Set())
  // 同步的紀錄：同一個 key 的寫回還沒結束時，再按一次直接略過
  const inFlight = useRef(new Set<string>())

  /** 執行寫回並提示；有寫入時回傳 true。 */
  const runWrite = useCallback(async <T extends WriteRecord>(key: string, action: () => Promise<T>, success: (record: T) => string): Promise<boolean> => {
    if (inFlight.current.has(key)) return false
    inFlight.current.add(key)
    setBusy(new Set(inFlight.current))
    try {
      const record = await action()
      if (record.writes.length === 0) return false
      toast(success(record), {
        action: {
          label: t('undo'),
          onClick: () => {
            void undoWrites(record).then(ok => { if (!ok) toast.error(t('undoStale')) })
          },
        },
      })
      return true
    } catch (error) {
      if (error instanceof StaleTaskError) toast.error(t('taskStale', { name: sourceName(error.path) }))
      else {
        console.error('[today] write failed:', error)
        toast.error(t('writeFailed'))
      }
      return false
    } finally {
      inFlight.current.delete(key)
      setBusy(new Set(inFlight.current))
    }
  }, [t])

  const toggleTask = useCallback((task: TaskRef, checked: boolean) => {
    void runWrite(`${task.path}:${task.line}`, () => setTaskChecked(task, checked), record => (
      record.nextDue !== undefined
        ? t('taskDoneNext', { name: sourceName(task.path), date: record.nextDue || t('noDate') })
        : checked ? t('taskDone', { name: sourceName(task.path) }) : t('taskUndone', { name: sourceName(task.path) })
    ))
  }, [runWrite, t])

  const schedule = useCallback((task: TaskRef, time: string) => {
    void runWrite(`${task.path}:${task.line}`, () => scheduleTask(task, time), () => (
      time ? t('timeBlocks.scheduled', { time }) : t('timeBlocks.cleared')
    ))
  }, [runWrite, t])

  /** Fork（almanac ALMNC-119.4）：待辦事項頁改日期；只改 📅，⏰ 時間照舊。 */
  const reschedule = useCallback((task: TaskRef, due: string) => {
    void runWrite(`${task.path}:${task.line}`, () => rescheduleTask(task, due), () => (
      t('taskRescheduled', { name: sourceName(task.path), date: due })
    ))
  }, [runWrite, t])

  const dropTask = useCallback((dragKey: string, time: string) => {
    const task = tasks.find(candidate => taskDragKey(candidate) === dragKey)
    if (task) schedule(task, time)
  }, [tasks, schedule])

  const addTask = useCallback((input: string) => runWrite('quick-add', async () => {
    const record = await quickAddTask(input, new Date())
    // Fork（almanac ALMNC-54.10，R2）：V3 今天頁新增的每日筆記條目自動交給指揮官（有寫進每日筆記才算）。
    const path = record.writes[0]?.path
    if (path) void import('@/lib/workbench/actions').then(({ registerDailyEntry }) => registerDailyEntry({ path, text: input })).catch(() => undefined)
    return record
  }, record => (
    t('quickAdd.added', { name: record.task.title })
  )), [runWrite, t])

  const stamp = useCallback((kind: StampKind) => {
    void runWrite(kind, () => stampToday(kind, now), () => t(`stamped.${kind}`))
  }, [runWrite, now, t])

  const carry = useCallback(() => {
    void runWrite('carry', () => carryYesterdayTasks(now), record => t('carry.done', { count: record.moved }))
  }, [runWrite, now, t])

  /** Fork（almanac ALMNC-111.4）：日誌頁焦點面板設定唯一要務／一件 MIT；有寫入時回傳 true。 */
  const setFocus = useCallback((slot: FocusSlot, text: string) => (
    runWrite(slot.kind === 'oneThing' ? 'focus:one' : `focus:mit:${slot.index}`, () => setTodayFocus(slot, text, now), () => (
      slot.kind === 'oneThing' ? t('focus.savedOneThing') : t('focus.savedMit')
    ))
  ), [runWrite, now, t])

  const openNote = useCallback((path: string) => {
    void useArticleStore.getState().setActiveFilePath(path)
  }, [])

  return { busy, toggleTask, schedule, reschedule, dropTask, addTask, stamp, carry, setFocus, openNote }
}
