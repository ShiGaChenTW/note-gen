'use client'

// Fork（almanac ALMNC-110.3）：領域頁整頁模式本體。讀 .notegen/slots/domain-page.openui（沒有檔案用預設＝原生順序），
// 用領域頁整頁的元件庫畫：DomainPage 先畫固定的頁首，再依序畫各區塊；原生區塊交回 DomainDetail 畫（DomainPageHostContext）。
// 頁面檔讀不懂、沒過檢查或畫的時候丟錯：退回原生畫面，頁首顯示錯誤與「回到預設」（壞檔改名 .bak，同 110.1）。
// 夥伴套用過修改後，頁首有「領域頁版面」一組按鈕：復原上一版、回到預設（同 110.2，版本存在 .notegen/slots/history/domain-page/）。
import { useMemo, type ReactNode } from 'react'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { LivePagePreview } from '@/lib/live-pages/preview'
import { DomainPageHostContext, domainPageLibrary, type DomainPageHost } from '@/lib/ui-slots/domain-page-library'
import { validateDomainPage } from '@/lib/ui-slots/domain-page-program'
import type { DomainPageSlotProps } from './domain-page-slot'
import { openSlotLink, useUiSlotFile } from './use-ui-slot-file'
import { SlotBoundary } from './ui-slot-view'

const SLOT_ID = 'domain-page'

export default function DomainPageView({ header, block, native }: DomainPageSlotProps) {
  const t = useTranslations('uiSlots')
  const { state, root, queries, busy, version, custom, canUndo, canReset, reset, undo } = useUiSlotFile(SLOT_ID)

  const controls = canUndo || canReset ? (
    <div role="group" aria-label={t('domainPage.controls')} className="flex min-w-0 flex-wrap items-center gap-1 text-ui-compact leading-5 text-muted-ink">
      {custom ? <span>{t('domainPage.customized')}</span> : null}
      {canUndo ? <Button type="button" size="sm" variant="ghost" className="h-6 px-2 text-ui-compact" disabled={busy} onClick={() => void undo()}>{t('undo')}</Button> : null}
      {canReset ? <Button type="button" size="sm" variant="ghost" className="h-6 px-2 text-ui-compact" disabled={busy} onClick={() => void reset()}>{t('reset')}</Button> : null}
    </div>
  ) : null

  const host = useMemo<DomainPageHost>(() => ({ header: links => header(links, controls), block }), [header, block, controls])

  const alert = (detail: string) => (
    <div role="alert" className="mt-1 flex flex-col items-start gap-2 rounded-(--r-md) border border-line bg-bg p-3 text-ui-compact leading-5">
      <p className="text-destructive wrap-break-word">{t('domainPage.error', { detail })}</p>
      <Button type="button" size="sm" variant="outline" disabled={busy || !root} onClick={() => void reset(true)}>{t('reset')}</Button>
    </div>
  )
  // 頁面畫不出來：原生畫面＋頁首的錯誤；畫出來了但某個 Query 或元件回報錯誤：頁面照畫，錯誤放最下面。
  const fallback = (detail: string): ReactNode => native(<>{controls}{alert(detail)}</>)

  if (state.kind === 'loading') return native()
  if (state.kind === 'broken') return fallback(state.detail)
  return (
    <SlotBoundary key={`${version}:${state.source}`} fallback={fallback}>
      <DomainPageHostContext.Provider value={host}>
        <LivePagePreview source={state.source} tools={queries} library={domainPageLibrary} validate={validateDomainPage}
          onOpenLink={(target, kind) => { void openSlotLink(target, kind).catch(() => toast.error(t('openFailed'))) }}
          renderError={(detail, phase) => phase === 'validate' ? fallback(detail) : alert(detail)} />
      </DomainPageHostContext.Provider>
    </SlotBoundary>
  )
}
