import { useMemo, useState, type ReactNode } from 'react'
import { useTranslations } from 'next-intl'
import { Renderer, type OpenUIError, type RendererProps } from './openui-local'
import { livePageLibrary, openLinkParams, SelectionContext, selectionParams } from './library'
import { linkKind, type LinkKind } from './links'
import { validateLivePage } from './program'

export interface LivePagePreviewProps {
  source: string
  tools?: RendererProps['toolProvider']
  streaming?: boolean
  /** 點到 LinkList 裡的連結；沒給就忽略點擊。目標已檢查過是筆記路徑或 https 網址。 */
  onOpenLink?: (target: string, kind: LinkKind) => void
  /**
   * 換掉預設的錯誤訊息（可自訂區塊要加「回到預設」）。phase：validate＝沒過檢查、頁面沒畫；render＝頁面畫了，
   * 但元件或 Query 回報錯誤（訊息接在頁面後面）。
   */
  renderError?: (detail: string, phase: 'validate' | 'render') => ReactNode
  /** Fork（almanac ALMNC-110.3）：換元件庫與對應的檢查（領域頁整頁用自己的元件庫）；沒給就是即時頁面的。 */
  library?: RendererProps['library']
  validate?: (source: string) => string | null
}

export function LivePagePreview({ source, tools, streaming = false, onOpenLink, renderError, library = livePageLibrary, validate = validateLivePage }: LivePagePreviewProps) {
  const t = useTranslations('livePages')
  const [selection, setSelection] = useState<ReadonlyMap<string, number>>(() => new Map())
  const [errors, setErrors] = useState<OpenUIError[]>([])
  const validationError = useMemo(() => streaming ? null : validate(source), [source, streaming, validate])

  const showError = (detail: string, phase: 'validate' | 'render') => renderError
    ? renderError(detail, phase)
    : <p role="alert" className="text-destructive">{t('previewError', { detail })}</p>

  if (validationError) return showError(validationError, 'validate')
  return (
    <SelectionContext.Provider value={selection}>
      <Renderer response={source} library={library} isStreaming={streaming}
        toolProvider={streaming ? null : tools}
        queryLoader={<p role="status" className="text-muted-ink">{t('querying')}</p>}
        onError={setErrors}
        onAction={event => {
          if (event.type === 'OpenLink') {
            const link = openLinkParams.safeParse(event.params)
            const kind = link.success ? linkKind(link.data.target) : null
            if (link.success && kind) onOpenLink?.(link.data.target, kind)
            return
          }
          if (event.type !== 'SelectOption') return
          const result = selectionParams.safeParse(event.params)
          if (result.success) {
            const { card, choice } = result.data
            setSelection(previous => new Map(previous).set(card, choice))
          }
        }}
      />
      {!streaming && errors.length ? showError(errors[0].message, 'render') : null}
    </SelectionContext.Provider>
  )
}
