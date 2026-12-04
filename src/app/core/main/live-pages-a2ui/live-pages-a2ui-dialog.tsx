'use client'

// Fork（almanac ALMNC-109）：A2UI 即時頁面（實驗）。和 ALMNC-108 的 OpenUI 版同樣的流程，用來對照：
// 輸入需求讓主要模型產生（或貼上 A2UI JSONL）→ 預覽 → 存成筆記庫裡的頁面檔 → 之後打開時重新查筆記庫。
// 頁面只讀筆記庫；問題卡的選擇只存在頁面資料（存檔時寫進頁面檔自己的 dataModel），不寫任何筆記。
import { useEffect, useId, useRef, useState } from 'react'
import { useTranslations } from 'next-intl'
import type { ActionPayload } from '@a2ui/web_core'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { generateLivePage, type LivePageUsage } from '@/lib/live-pages-a2ui/generate'
import {
  EXAMPLE_PAGE_FILE, LivePageError, type LivePage, MAX_PAGE_LENGTH, parsePageFile, serializePageFile, snapshotPageData,
} from '@/lib/live-pages-a2ui/page-file'
import { createLivePageRenderer, fillLivePageData, type LivePageRenderer, LivePageSurface, showLivePage } from '@/lib/live-pages-a2ui/preview'
import { createLivePageVault } from '@/lib/live-pages-a2ui/vault'
import { getWorkspaceAbsolutePath } from '@/lib/workspace'

type DialogError =
  | { kind: 'noModel' | 'vaultError' }
  | { kind: 'generationError'; detail: string }
  | { kind: 'invalidPage'; code: LivePageError['code']; detail: string }

type Vault = ReturnType<typeof createLivePageVault>

const unavailable: Vault['query'] = async () => { throw new Error('Vault unavailable') }

function errorDetail(error: unknown) {
  return error instanceof Error ? error.message : String(error)
}

function pageData(renderer: LivePageRenderer | null, page: LivePage) {
  return snapshotPageData(renderer?.model.surfacesMap.get(page.surfaceId)?.dataModel.get('/'), page.dataSources)
}

export default function LivePagesA2uiDialog({ onClose }: { onClose: () => void }) {
  const t = useTranslations('livePagesA2ui')
  const id = useId()
  const request = useRef<AbortController | null>(null)
  const [vault, setVault] = useState<Vault>()
  const [saved, setSaved] = useState<string[]>([])
  const [selected, setSelected] = useState('')
  const [name, setName] = useState('')
  const [instruction, setInstruction] = useState('')
  const [source, setSource] = useState('')
  const [raw, setRaw] = useState('')
  // 目前畫面上的頁面與它對應的頁面檔文字；文字被改過就要重新預覽才能存。
  const [current, setCurrent] = useState<{ page: LivePage; text: string } | null>(null)
  const [renderer, setRenderer] = useState<LivePageRenderer | null>(null)
  // 每換一個 renderer 就換 key，讓畫面的錯誤邊界重新開始。
  const [rendererVersion, setRendererVersion] = useState(0)
  const [busy, setBusy] = useState<'generate' | 'query' | 'disk' | null>(null)
  const [error, setError] = useState<DialogError>()
  const [sourceErrors, setSourceErrors] = useState<{ path: string; message: string }[]>([])
  const [answer, setAnswer] = useState('')
  const [savedName, setSavedName] = useState('')
  const [usage, setUsage] = useState<LivePageUsage | null>(null)
  const streaming = busy === 'generate'
  const saveable = !!current && current.text === source && !busy

  useEffect(() => {
    let active = true
    void getWorkspaceAbsolutePath().then(async root => {
      const next = createLivePageVault(root)
      const names = await next.list()
      if (!active) return
      setVault(next)
      setSaved(names)
    }).catch(() => { if (active) setError({ kind: 'vaultError' }) })
    return () => {
      active = false
      request.current?.abort()
    }
  }, [])

  function newRenderer() {
    const next = createLivePageRenderer((action: ActionPayload) => {
      const choice = Object.values(action.context ?? {}).find(value => typeof value === 'string')
      setAnswer(typeof choice === 'string' ? choice : action.name)
    })
    setRenderer(next)
    setRendererVersion(version => version + 1)
    setAnswer('')
    setSourceErrors([])
    return next
  }

  function reset() {
    setError(undefined)
    setSavedName('')
    setUsage(null)
  }

  async function preview(text: string, page?: LivePage) {
    reset()
    setSource(text)
    let parsed: LivePage
    try {
      parsed = page ?? parsePageFile(text)
    } catch (caught) {
      setCurrent(null)
      setRenderer(null)
      if (caught instanceof LivePageError) setError({ kind: 'invalidPage', code: caught.code, detail: caught.detail })
      else setError({ kind: 'invalidPage', code: 'invalidStructure', detail: errorDetail(caught) })
      return
    }
    const next = newRenderer()
    setCurrent({ page: parsed, text })
    setBusy('query')
    try {
      setSourceErrors(await showLivePage(next, parsed, vault?.query ?? unavailable))
    } catch (caught) {
      setRenderer(null)
      setCurrent(null)
      setError({ kind: 'invalidPage', code: 'invalidMessages', detail: errorDetail(caught) })
    } finally {
      setBusy(null)
    }
  }

  async function generate() {
    const controller = new AbortController()
    request.current = controller
    reset()
    setRaw('')
    setCurrent(null)
    const next = newRenderer()
    setBusy('generate')
    try {
      const result = await generateLivePage(instruction.trim(), next, setRaw, controller.signal)
      if (controller.signal.aborted) return
      if (!result) {
        setRenderer(null)
        setError({ kind: 'noModel' })
        return
      }
      const text = serializePageFile(result.page.messages, pageData(next, result.page))
      setSource(text)
      setCurrent({ page: result.page, text })
      setUsage(result.usage)
      setBusy('query')
      setSourceErrors(await fillLivePageData(next, result.page, vault?.query ?? unavailable))
    } catch (caught) {
      if (!controller.signal.aborted) {
        setCurrent(null)
        setError({ kind: 'generationError', detail: errorDetail(caught) })
      }
    } finally {
      request.current = null
      setBusy(null)
    }
  }

  async function openSaved() {
    if (!vault || !selected) return
    reset()
    setBusy('disk')
    try {
      const { text, page } = await vault.open(selected)
      setName(selected)
      setBusy(null)
      await preview(text, page)
    } catch {
      setError({ kind: 'vaultError' })
    } finally {
      setBusy(null)
    }
  }

  async function save() {
    if (!saveable || !vault || !current) return
    setError(undefined)
    setSavedName('')
    setBusy('disk')
    const filename = name.trim()
    try {
      await vault.save(filename, serializePageFile(current.page.messages, pageData(renderer, current.page)))
      setSaved(previous => [...new Set([...previous, filename])].sort((a, b) => a.localeCompare(b)))
      setSelected(filename)
      setSavedName(filename)
    } catch {
      setError({ kind: 'vaultError' })
    } finally {
      setBusy(null)
    }
  }

  function errorMessage(value: DialogError) {
    switch (value.kind) {
      case 'generationError': return t('generationError', { detail: value.detail })
      case 'invalidPage': return t('invalidPage', { reason: t(`errors.${value.code}`), detail: value.detail || '—' })
      default: return t(value.kind)
    }
  }

  return (
    <Dialog open onOpenChange={open => { if (!open) onClose() }}>
      <DialogContent showCloseButton={false} className="flex max-h-[85vh] flex-col overflow-y-auto sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle>{t('title')}</DialogTitle>
          <DialogDescription>{t('intro')}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 md:grid-cols-2">
          <div className="grid content-start gap-3">
            <form className="grid gap-2" onSubmit={event => { event.preventDefault(); if (!busy && instruction.trim()) void generate() }}>
              <label htmlFor={`${id}-request`}>{t('instruction')}</label>
              <div className="flex gap-2">
                <Input id={`${id}-request`} value={instruction} maxLength={1000} disabled={!!busy}
                  onChange={event => setInstruction(event.target.value)} />
                {streaming
                  ? <Button type="button" variant="outline" onClick={() => request.current?.abort()}>{t('cancel')}</Button>
                  : <Button type="submit" disabled={!!busy || !instruction.trim()}>{t('generate')}</Button>}
              </div>
            </form>
            <label htmlFor={`${id}-source`}>{t('source')}</label>
            <Textarea id={`${id}-source`} className="min-h-40 font-mono text-xs" value={source} spellCheck={false}
              disabled={!!busy} maxLength={MAX_PAGE_LENGTH} onChange={event => setSource(event.target.value)} />
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" disabled={!!busy} onClick={() => void preview(EXAMPLE_PAGE_FILE)}>{t('example')}</Button>
              <Button type="button" variant="outline" disabled={!!busy || !source.trim()} onClick={() => void preview(source)}>{t('preview')}</Button>
            </div>
            <label htmlFor={`${id}-name`}>{t('pageName')}</label>
            <div className="flex gap-2">
              <Input id={`${id}-name`} value={name} maxLength={60} disabled={!!busy}
                onChange={event => setName(event.target.value)} />
              <Button type="button" variant="outline" disabled={!vault || !saveable || !name.trim()}
                onClick={() => void save()}>{t('save')}</Button>
            </div>
            {saved.length ? (
              <>
                <label htmlFor={`${id}-saved`}>{t('savedPages')}</label>
                <div className="flex gap-2">
                  <select id={`${id}-saved`} className="min-w-0 flex-1 rounded-md border bg-background px-2"
                    disabled={!!busy} value={selected} onChange={event => setSelected(event.target.value)}>
                    <option value="">{t('choosePage')}</option>
                    {saved.map(page => <option key={page}>{page}</option>)}
                  </select>
                  <Button type="button" variant="outline" disabled={!!busy || !selected}
                    onClick={() => void openSaved()}>{t('open')}</Button>
                </div>
              </>
            ) : null}
            {raw ? (
              <details>
                <summary className="cursor-pointer text-muted-ink">{t('modelOutput')}</summary>
                <pre className="mt-2 max-h-48 overflow-auto rounded-md bg-muted p-2 text-xs whitespace-pre-wrap">{raw}</pre>
              </details>
            ) : null}
          </div>
          <div className="min-w-0 space-y-3" aria-label={t('preview')} role="region">
            {streaming ? <p role="status" className="text-muted-ink">{t('generating')}</p> : null}
            {busy === 'query' ? <p role="status" className="text-muted-ink">{t('querying')}</p> : null}
            {usage ? <p className="text-muted-ink">{t('usage', { ...usage })}</p> : null}
            {sourceErrors.map(item => (
              <p key={item.path} className="text-destructive">{t('sourceError', { path: item.path, detail: item.message })}</p>
            ))}
            {renderer ? (
              <LivePageSurface key={rendererVersion} renderer={renderer}
                fallback={<p className="text-destructive">{t('renderError')}</p>} />
            ) : null}
            {answer ? <p role="status" className="text-muted-ink">{t('answered', { choice: answer })}</p> : null}
          </div>
        </div>
        {error ? <p role="alert" className="text-destructive">{errorMessage(error)}</p> : null}
        {savedName ? <p role="status" className="text-muted-ink">{t('saved', { name: savedName })}</p> : null}
        <Button className="self-end" type="button" variant="outline" onClick={onClose}>{t('close')}</Button>
      </DialogContent>
    </Dialog>
  )
}
