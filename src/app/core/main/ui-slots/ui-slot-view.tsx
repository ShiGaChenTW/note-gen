'use client'

// Fork（almanac ALMNC-110.1）：可自訂區塊本體。讀筆記庫的 .notegen/slots/<id>.openui（沒有檔案就用登記表的預設內容），
// 交給即時頁面（108）的 LivePagePreview 畫，Query 一樣只有唯讀查詢。檔案讀不懂、程式解析失敗、元件未定義或畫的時候丟錯，
// 都只在這一塊顯示錯誤與「回到預設」（error boundary 擋住），畫面其他部分照常。回到預設＝把檔案改名成 .bak。
// Fork（almanac ALMNC-110.2）：夥伴套用過修改後，標題旁有「復原上一版」（有舊版本時）與「回到預設」（有自訂內容時）；
// 內容檔改了（套用、復原）會透過 useUiSlotStore 的 revisions 重新讀檔。
import { Component, useEffect, useMemo, useState, type ErrorInfo, type ReactNode } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { SectionLabel } from '@/components/v3/section-label'
import type { LinkKind } from '@/lib/live-pages/links'
import { LivePagePreview } from '@/lib/live-pages/preview'
import { validateLivePage } from '@/lib/live-pages/program'
import { createLivePageQueries } from '@/lib/live-pages/vault'
import { createUiSlotFiles, UiSlotFileError, type UiSlotStatus } from '@/lib/ui-slots/files'
import { findUiSlot } from '@/lib/ui-slots/registry'
import { cn } from '@/lib/utils'
import { getWorkspaceAbsolutePath } from '@/lib/workspace'
import useArticleStore from '@/stores/article'
import useSettingStore from '@/stores/setting'
import { useUiSlotStore } from '@/stores/ui-slots'
import type { UiSlotProps } from './ui-slot'

class SlotBoundary extends Component<{ fallback: (detail: string) => ReactNode, children: ReactNode }, { error: string | null }> {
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

type SlotState =
  | { kind: 'loading' }
  | { kind: 'ready', source: string, root: string | null, status: UiSlotStatus }
  | { kind: 'broken', detail: string, root: string, status: UiSlotStatus }

async function openLink(target: string, kind: LinkKind) {
  if (kind === 'url') {
    const { openUrl } = await import('@tauri-apps/plugin-opener')
    await openUrl(target)
  } else {
    await useArticleStore.getState().setActiveFilePath(target)
  }
}

export default function UiSlotView({ id, className, underline, labelClassName }: UiSlotProps) {
  const t = useTranslations('uiSlots')
  const locale = useLocale()
  const workspacePath = useSettingStore(state => state.workspacePath)
  const [state, setState] = useState<SlotState>({ kind: 'loading' })
  const [version, setVersion] = useState(0)
  const revision = useUiSlotStore(store => store.revisions[id] ?? 0)
  const bump = useUiSlotStore(store => store.bump)
  const [resetting, setResetting] = useState(false)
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

  async function reset(broken = false) {
    if (!root) return
    setResetting(true)
    try {
      await createUiSlotFiles(root).reset(id, { broken })
      setVersion(previous => previous + 1)
      bump(id)
    } catch {
      toast.error(t('resetFailed'))
    } finally {
      setResetting(false)
    }
  }

  async function undo() {
    if (!root) return
    setResetting(true)
    try {
      await createUiSlotFiles(root).undo(id)
      setVersion(previous => previous + 1)
      bump(id)
    } catch {
      toast.error(t('undoFailed'))
    } finally {
      setResetting(false)
    }
  }

  const status = state.kind === 'loading' ? null : state.status
  // 內容畫不出來時錯誤訊息裡已經有「回到預設」，標題旁就不再放一個。
  const canReset = Boolean(status?.custom && state.kind === 'ready' && !validateLivePage(state.source))
  const actions = status && root && (status.history > 0 || canReset) ? (
    <span className="flex shrink-0 gap-1">
      {status.history > 0 ? (
        <Button type="button" size="sm" variant="ghost" className="h-6 px-2 text-ui-compact" disabled={resetting} onClick={() => void undo()}>{t('undo')}</Button>
      ) : null}
      {canReset ? (
        <Button type="button" size="sm" variant="ghost" className="h-6 px-2 text-ui-compact" disabled={resetting} onClick={() => void reset()}>{t('reset')}</Button>
      ) : null}
    </span>
  ) : null

  const errorView = (detail: string) => (
    <div role="alert" className="flex flex-col items-start gap-2 rounded-(--r-md) border border-line bg-bg p-3 text-ui-compact leading-5">
      <p className="text-destructive wrap-break-word">{t('error', { detail })}</p>
      <Button type="button" size="sm" variant="outline" disabled={resetting || !root} onClick={() => void reset(true)}>{t('reset')}</Button>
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
            onOpenLink={(target, kind) => { void openLink(target, kind).catch(() => toast.error(t('openFailed'))) }}
            renderError={errorView} />
        </SlotBoundary>
      ) : null}
    </section>
  )
}
