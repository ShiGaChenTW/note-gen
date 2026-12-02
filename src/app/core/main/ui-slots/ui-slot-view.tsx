'use client'

// Fork（almanac ALMNC-110.1）：可自訂區塊本體。讀筆記庫的 .notegen/slots/<id>.openui（沒有檔案就用登記表的預設內容），
// 交給即時頁面（108）的 LivePagePreview 畫，Query 一樣只有唯讀查詢。檔案讀不懂、程式解析失敗、元件未定義或畫的時候丟錯，
// 都只在這一塊顯示錯誤與「回到預設」（error boundary 擋住），畫面其他部分照常。回到預設＝把檔案改名成 .bak。
// Fork（almanac ALMNC-110.2）：夥伴套用過修改後，標題旁有「復原上一版」（有舊版本時）與「回到預設」（有自訂內容時）；
// 內容檔改了（套用、復原）會透過 useUiSlotStore 的 revisions 重新讀檔。
// Fork（almanac ALMNC-110.3）：讀檔、復原、回到預設抽到 use-ui-slot-file.ts，跟領域頁整頁共用。
import { Component, type ErrorInfo, type ReactNode } from 'react'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { SectionLabel } from '@/components/v3/section-label'
import { LivePagePreview } from '@/lib/live-pages/preview'
import { cn } from '@/lib/utils'
import type { UiSlotProps } from './ui-slot'
import { openSlotLink, useUiSlotFile } from './use-ui-slot-file'

export class SlotBoundary extends Component<{ fallback: (detail: string) => ReactNode, children: ReactNode }, { error: string | null }> {
  state: { error: string | null } = { error: null }

  static getDerivedStateFromError(error: unknown) {
    return { error: error instanceof Error && error.message ? error.message : 'render-failed' }
  }

  componentDidCatch(error: unknown, info: ErrorInfo) {
    console.warn('[ui-slots] 區塊畫面出錯，只停用這一塊', error, info.componentStack)
  }

  render() {
    return this.state.error === null ? this.props.children : this.props.fallback(this.state.error)
  }
}

export default function UiSlotView({ id, className, underline, labelClassName }: UiSlotProps) {
  const t = useTranslations('uiSlots')
  const { state, root, queries, busy, version, canUndo, canReset, reset, undo } = useUiSlotFile(id)

  const actions = canUndo || canReset ? (
    <span className="flex shrink-0 gap-1">
      {canUndo ? (
        <Button type="button" size="sm" variant="ghost" className="h-6 px-2 text-ui-compact" disabled={busy} onClick={() => void undo()}>{t('undo')}</Button>
      ) : null}
      {canReset ? (
        <Button type="button" size="sm" variant="ghost" className="h-6 px-2 text-ui-compact" disabled={busy} onClick={() => void reset()}>{t('reset')}</Button>
      ) : null}
    </span>
  ) : null

  const errorView = (detail: string) => (
    <div role="alert" className="flex flex-col items-start gap-2 rounded-(--r-md) border border-line bg-bg p-3 text-ui-compact leading-5">
      <p className="text-destructive wrap-break-word">{t('error', { detail })}</p>
      <Button type="button" size="sm" variant="outline" disabled={busy || !root} onClick={() => void reset(true)}>{t('reset')}</Button>
    </div>
  )

  return (
    <section aria-label={t(`slots.${id}` as 'slots.domain-overview')} className={cn('flex flex-col gap-1.5', className)}>
      {actions ? (
        <div className={cn('flex min-w-0 items-center justify-between gap-2', underline && 'border-b border-line pb-1.5')}>
          <SectionLabel as="h2" className={labelClassName}>{t('heading')}</SectionLabel>
          {actions}
        </div>
      ) : <SectionLabel as="h2" underline={underline} className={labelClassName}>{t('heading')}</SectionLabel>}
      {state.kind === 'broken' ? errorView(state.detail) : null}
      {state.kind === 'ready' ? (
        <SlotBoundary key={`${version}:${state.source}`} fallback={errorView}>
          <LivePagePreview source={state.source} tools={queries}
            onOpenLink={(target, kind) => { void openSlotLink(target, kind).catch(() => toast.error(t('openFailed'))) }}
            renderError={errorView} />
        </SlotBoundary>
      ) : null}
    </section>
  )
}
