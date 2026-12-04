'use client'

// Fork（almanac ALMNC-122.12）：在新視窗打開的提案詳情（唯讀）。只有內容與必要的按鈕：標題、寫到哪裡、風險與完整差異，
// 底下「接受／放棄」。按下去不在這個視窗改資料，送給主視窗用工作台同一套動作執行（proposal-window-protocol.ts）；
// 成功就關掉這個視窗，提案已經在別處處理掉就說明並留著讓 Scott 自己關。
import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslations } from 'next-intl'
import { Button } from '@/components/ui/button'
import { Spinner } from '@/components/ui/spinner'
import { loadProposalWindowSnapshot, removeProposalWindowSnapshot, type ProposalWindowSnapshot } from '@/lib/content-windows'
import {
  PROPOSAL_WINDOW_DECIDE, PROPOSAL_WINDOW_DECIDED, type ProposalWindowAction, type ProposalWindowDecidedReply,
} from '@/lib/proposal-window-protocol'
import { MAIN_WINDOW_LABEL } from '@/lib/window-role'
import { actionLabelKey } from '@/lib/workbench/cards'
import { cn } from '@/lib/utils'
import { destinationText } from '@/app/core/main/decide/decide-parts'
import { ProposalChanges, RiskBadge } from '@/app/core/main/decide/proposal-risk'

type Status = { kind: 'idle' } | { kind: 'working', action: ProposalWindowAction } | { kind: 'gone' } | { kind: 'failed', message: string }

async function closeSelf(label: string) {
  await removeProposalWindowSnapshot(label).catch(() => undefined)
  const { getCurrentWindow } = await import('@tauri-apps/api/window')
  await getCurrentWindow().destroy()
}

export function ProposalWindowView() {
  const t = useTranslations('workbench')
  const tWindow = useTranslations('workbench.window')
  const decideT = useTranslations('decide')
  const [snapshot, setSnapshot] = useState<ProposalWindowSnapshot | null>(null)
  const [missing, setMissing] = useState(false)
  const [status, setStatus] = useState<Status>({ kind: 'idle' })
  const [isMacOS, setIsMacOS] = useState(false)
  const labelRef = useRef('')

  useEffect(() => {
    const label = new URLSearchParams(window.location.search).get('label') ?? ''
    labelRef.current = label
    void import('@tauri-apps/plugin-os').then(({ platform }) => setIsMacOS(platform() === 'macos')).catch(() => undefined)
    if (!label) {
      setMissing(true)
      return
    }
    let disposed = false
    let unlisten: (() => void) | undefined
    void loadProposalWindowSnapshot(label).then(value => {
      if (disposed) return
      if (value) setSnapshot(value)
      else setMissing(true)
    }).catch(() => { if (!disposed) setMissing(true) })
    // 同一張提案再按一次「在新視窗打開」：主視窗會更新快照並聚焦這個視窗，這裡跟著重讀。
    void import('@tauri-apps/api/window').then(async ({ getCurrentWindow }) => {
      const stop = await getCurrentWindow().onFocusChanged(({ payload: focused }) => {
        if (!focused) return
        void loadProposalWindowSnapshot(label).then(value => { if (!disposed && value) setSnapshot(value) }).catch(() => undefined)
      })
      if (disposed) stop()
      else unlisten = stop
    }).catch(() => undefined)
    return () => {
      disposed = true
      unlisten?.()
    }
  }, [])

  useEffect(() => {
    let disposed = false
    let unlisten: (() => void) | undefined
    void import('@tauri-apps/api/event').then(async ({ listen }) => {
      const stop = await listen<ProposalWindowDecidedReply>(PROPOSAL_WINDOW_DECIDED, ({ payload }) => {
        if (payload.label !== labelRef.current) return
        if (payload.outcome === 'done') void closeSelf(labelRef.current)
        else if (payload.outcome === 'gone') setStatus({ kind: 'gone' })
        else setStatus({ kind: 'failed', message: payload.message ?? '' })
      })
      if (disposed) stop()
      else unlisten = stop
    }).catch(() => undefined)
    return () => {
      disposed = true
      unlisten?.()
    }
  }, [])

  const decide = useCallback(async (action: ProposalWindowAction) => {
    if (!snapshot) return
    setStatus({ kind: 'working', action })
    try {
      const { emitTo } = await import('@tauri-apps/api/event')
      await emitTo(MAIN_WINDOW_LABEL, PROPOSAL_WINDOW_DECIDE, { label: labelRef.current, key: snapshot.card.key, action })
    } catch (error) {
      setStatus({ kind: 'failed', message: error instanceof Error ? error.message : String(error) })
    }
  }, [snapshot])

  if (missing) {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center gap-3 bg-bg p-8 text-ui-compact text-muted-ink">
        <p>{tWindow('missing')}</p>
        <Button variant="outline" onClick={() => void closeSelf(labelRef.current)}>{tWindow('close')}</Button>
      </main>
    )
  }
  if (!snapshot) return <main className="flex min-h-screen items-center justify-center bg-bg"><Spinner /></main>

  const { card, commanderName } = snapshot
  const item = card.decide
  const actions = (['accept', 'drop'] as const).filter(action => card.actions.includes(action) && !card.disabledActions?.includes(action))
  const working = status.kind === 'working'
  const settled = status.kind === 'gone'

  return (
    <main className="flex h-screen min-h-0 flex-col overflow-hidden bg-bg text-ink" data-testid="proposal-window">
      <header className={cn('flex h-9 shrink-0 items-center border-b border-line', isMacOS ? 'pl-[70px]' : 'pl-3')} data-tauri-drag-region>
        <span className="min-w-0 flex-1 truncate text-xs text-muted-ink" data-tauri-drag-region>{t('title')}</span>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
        <div className="flex items-start gap-3">
          <h1 className="min-w-0 flex-1 text-base font-semibold break-words" data-testid="proposal-window-title">{card.title}</h1>
          <RiskBadge card={card} />
        </div>
        {(card.path || card.summary) && (
          <p className="mt-1 truncate text-xs text-muted-ink" title={card.path}>{[card.path, card.summary].filter(Boolean).join(' · ')}</p>
        )}
        {item && (
          <div className="mt-3 text-ui-compact leading-6 text-muted-ink">
            {item.preview.type !== 'job' && (
              <p>{t(item.kind === 'delete' ? 'deletesTarget' : 'writesTo', { dest: destinationText(decideT, item.preview) })}</p>
            )}
            <ProposalChanges card={card} item={item} />
          </div>
        )}
      </div>
      <footer className="flex shrink-0 flex-wrap items-center gap-2 border-t border-line px-5 py-3">
        {actions.map((action, index) => (
          <Button
            key={action}
            data-action={action}
            variant={index === 0 ? 'default' : 'outline'}
            disabled={working || settled}
            onClick={() => void decide(action)}
          >
            {t(`actions.${actionLabelKey(card, action)}`, { name: commanderName })}
          </Button>
        ))}
        <span className="min-w-0 flex-1 truncate text-ui-compact text-muted-ink" role="status">
          {working ? tWindow('working') : status.kind === 'gone' ? tWindow('gone') : status.kind === 'failed' ? tWindow('failed', { message: status.message }) : ''}
        </span>
        <Button variant="ghost" onClick={() => void closeSelf(labelRef.current)}>{tWindow('close')}</Button>
      </footer>
    </main>
  )
}
