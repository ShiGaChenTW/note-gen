/**
 * ALMNC-122.1：衍生面板的讀取失敗訊息。和「沒有資料」分開呈現：失敗用 role="alert" 並附重試；
 * 沒有資料的區段由各面板直接不渲染（借 Reflect backlinks panel 的做法），不留標題與空框。
 */
export function PanelError({ message, retryLabel, onRetry }: { message: string; retryLabel: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex flex-wrap items-center gap-2 py-4 text-destructive">
      <span>{message}</span>
      {onRetry && <button type="button" onClick={onRetry} className="min-h-6 cursor-pointer rounded-(--r-ctl) border border-line px-2 text-ui-compact text-ink outline-none hover:bg-hover focus-visible:ring-1 focus-visible:ring-ring">{retryLabel}</button>}
    </div>
  )
}
