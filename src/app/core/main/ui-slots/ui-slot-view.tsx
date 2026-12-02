'use client'

// Fork（almanac ALMNC-110.1）：可自訂區塊本體。讀筆記庫的 .notegen/slots/<id>.openui（沒有檔案就用登記表的預設內容），
// 交給即時頁面（108）的 LivePagePreview 畫，Query 一樣只有唯讀查詢。檔案讀不懂、程式解析失敗、元件未定義或畫的時候丟錯，
// 都只在這一塊顯示錯誤與「回到預設」（error boundary 擋住），畫面其他部分照常。回到預設＝把檔案改名成 .bak。
import { Component, useEffect, useMemo, useState, type ErrorInfo, type ReactNode } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { SectionLabel } from '@/components/v3/section-label'
import type { LinkKind } from '@/lib/live-pages/links'
import { LivePagePreview } from '@/lib/live-pages/preview'
import { createLivePageQueries } from '@/lib/live-pages/vault'
import { createUiSlotFiles, UiSlotFileError } from '@/lib/ui-slots/files'
import { findUiSlot } from '@/lib/ui-slots/registry'
import { cn } from '@/lib/utils'
import { getWorkspaceAbsolutePath } from '@/lib/workspace'
import useArticleStore from '@/stores/article'
import useSettingStore from '@/stores/setting'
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
  | { kind: 'ready', source: string, root: string | null }
  | { kind: 'broken', detail: string, root: string }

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
        if (active) setState({ kind: 'ready', source: slot.defaultSource(locale), root: null })
        return
      }
      try {
        const source = await createUiSlotFiles(workspace).read(id)
        if (active) setState({ kind: 'ready', source: source ?? slot.defaultSource(locale), root: workspace })
      } catch (error) {
        if (active) setState({ kind: 'broken', detail: error instanceof UiSlotFileError ? error.message : 'unreadable', root: workspace })
      }
    })()
    return () => { active = false }
  }, [id, locale, workspacePath, version])

  async function reset() {
    if (!root) return
    setResetting(true)
    try {
      await createUiSlotFiles(root).reset(id)
      setVersion(previous => previous + 1)
    } catch {
      toast.error(t('resetFailed'))
    } finally {
      setResetting(false)
    }
  }

  const errorView = (detail: string) => (
    <div role="alert" className="flex flex-col items-start gap-2 rounded-(--r-md) border border-line bg-bg p-3 text-ui-compact leading-5">
      <p className="text-destructive wrap-break-word">{t('error', { detail })}</p>
      <Button type="button" size="sm" variant="outline" disabled={resetting || !root} onClick={() => void reset()}>{t('reset')}</Button>
    </div>
  )

  return (
    <section aria-label={t(`slots.${id}` as 'slots.domain-overview')} className={cn('flex flex-col gap-1.5', className)}>
      <SectionLabel as="h2" underline={underline} className={labelClassName}>{t('heading')}</SectionLabel>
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
