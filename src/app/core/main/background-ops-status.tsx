'use client'

// Fork（almanac ALMNC-122.9）：V3 狀態列的背景作業（同步、RSS 抓取、夥伴產生提案）。
// 狀態列顯示產品狀態：失敗以紅色常駐（停留到重試成功或略過）、否則顯示同步中／夥伴進行中；點開是背景作業清單。
// 狀態轉換在 src/lib/background-ops/model.ts，store 在 src/stores/background-ops.ts。
// Fork（almanac ALMNC-111.3）：清單底部「查看任務」打開背景任務清單（任務抽屜，可續跑沒做完的任務），
// V3 不另做一套入口；classic 是首頁任務卡的「查看全部」。
import { useState } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import { Activity, CircleAlert, ListRestart, LoaderCircle } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverHeader, PopoverTitle, PopoverTrigger } from '@/components/ui/popover'
import { listedOps, summarizeOps, type BackgroundOp, type BackgroundOpKind } from '@/lib/background-ops/model'
import { useBackgroundOpsStore } from '@/stores/background-ops'
import { useSettingsDialogStore, type SettingSection } from '@/stores/settings-dialog'
import { cn } from '@/lib/utils'
import { openBackgroundTasks } from './anywhere/maintenance-commands'

/** 「前往設定」開哪一頁：同步設定、RSS 訂閱（在電子紙頁）、夥伴用的 AI 模型。 */
const SETTINGS_SECTION: Record<BackgroundOpKind, SettingSection> = {
  sync: 'sync',
  rss: 'eink',
  partner: 'ai',
}

function formatTime(timestamp: number, locale: string) {
  return new Date(timestamp).toLocaleString(locale, { dateStyle: 'short', timeStyle: 'short' })
}

function OpRow({ op, onNavigate }: { op: BackgroundOp, onNavigate: () => void }) {
  const t = useTranslations('statusBar.backgroundOps')
  const locale = useLocale()
  const retry = useBackgroundOpsStore(state => state.retry)
  const dismiss = useBackgroundOpsStore(state => state.dismiss)
  const name = t(`kinds.${op.kind}`)
  const status = op.running
    ? (op.progress ? t('progress', { done: op.progress.done, total: op.progress.total }) : t('running'))
    : op.lastSuccessAt ? t('lastSuccess', { time: formatTime(op.lastSuccessAt, locale) }) : null

  return (
    <li data-background-op={op.kind} data-failed={op.failure ? 'true' : undefined}
      className={cn('space-y-1.5 rounded-(--r-ctl) px-2 py-2', op.failure && 'bg-danger/10')}>
      <div className="flex items-center gap-2">
        {op.running
          ? <LoaderCircle className="size-3.5 shrink-0 animate-spin text-muted-ink" aria-hidden />
          : op.failure ? <CircleAlert className="size-3.5 shrink-0 text-danger" aria-hidden />
            : <Activity className="size-3.5 shrink-0 text-muted-ink" aria-hidden />}
        <span className="min-w-0 flex-1 truncate font-medium text-ink">{name}</span>
        {status && <span className="shrink-0 text-muted-ink tabular-nums">{status}</span>}
      </div>
      {op.failure && (
        <>
          <p className="text-danger">{t('failedAt', { time: formatTime(op.failure.at, locale) })}</p>
          <p className="max-h-32 overflow-y-auto overscroll-contain whitespace-pre-wrap text-ink [overflow-wrap:anywhere]">{op.failure.message}</p>
          {op.retrying && <p className="text-muted-ink">{t('retrying')}</p>}
          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
            <Button type="button" size="sm" variant="outline" className="h-7" disabled={op.retrying || op.running}
              aria-label={t('retryLabel', { name })} onClick={() => void retry(op.kind)}>
              {t('retry')}
            </Button>
            <Button type="button" size="sm" variant="outline" className="h-7"
              aria-label={t('openSettingsLabel', { name })}
              onClick={() => {
                onNavigate()
                useSettingsDialogStore.getState().openSettings(SETTINGS_SECTION[op.kind])
              }}>
              {t('openSettings')}
            </Button>
            <Button type="button" size="sm" variant="ghost" className="h-7 text-muted-ink"
              aria-label={t('dismissLabel', { name })} onClick={() => dismiss(op.kind)}>
              {t('dismiss')}
            </Button>
          </div>
        </>
      )}
    </li>
  )
}

export function BackgroundOpsStatus() {
  const t = useTranslations('statusBar.backgroundOps')
  const ops = useBackgroundOpsStore(state => state.ops)
  const [open, setOpen] = useState(false)
  const summary = summarizeOps(ops)
  const items = listedOps(ops)
  const failed = summary.failed.length
  const running = [
    summary.syncing && t('syncing'),
    summary.partnerRunning && t('partnerRunning'),
    summary.rssRunning && t('rssRunning'),
  ].filter((label): label is string => Boolean(label))
  const label = failed ? t('failedCount', { count: failed }) : running.join(' · ')

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button type="button" data-background-ops-status={failed ? 'failed' : running.length ? 'running' : 'idle'}
          aria-label={label ? `${t('title')}：${label}` : t('title')} title={t('title')}
          className={cn('flex h-5 cursor-pointer items-center gap-1 rounded-(--r-sm) px-1.5 hover:bg-hover',
            failed ? 'bg-danger/10 text-danger' : 'text-muted-ink')}>
          {failed ? <CircleAlert className="size-3" aria-hidden />
            : running.length ? <LoaderCircle className="size-3 animate-spin" aria-hidden />
              : <Activity className="size-3" aria-hidden />}
          {label && <span className="whitespace-nowrap">{label}</span>}
        </button>
      </PopoverTrigger>
      <PopoverContent side="top" align="start" sideOffset={4} collisionPadding={8} aria-label={t('title')}
        className="block max-h-(--radix-popover-content-available-height) w-80 max-w-[calc(100vw-1rem)] space-y-2 overflow-y-auto overscroll-contain p-2 text-xs">
        <PopoverHeader className="px-2 pt-1">
          <PopoverTitle className="text-sm font-semibold text-ink">{t('title')}</PopoverTitle>
        </PopoverHeader>
        {items.length
          ? <ul className="space-y-1" aria-label={t('title')}>
            {items.map(op => <OpRow key={op.kind} op={op} onNavigate={() => setOpen(false)} />)}
          </ul>
          : <p className="px-2 pb-2 text-muted-ink">{t('empty')}</p>}
        <div className="border-t border-line-soft px-1 pt-2">
          <Button type="button" size="sm" variant="ghost" className="h-7 text-muted-ink"
            aria-label={t('openTasksLabel')}
            onClick={() => {
              setOpen(false)
              openBackgroundTasks()
            }}>
            <ListRestart className="size-3.5" aria-hidden />
            {t('openTasks')}
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  )
}
