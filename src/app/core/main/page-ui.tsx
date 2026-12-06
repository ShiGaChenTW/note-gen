'use client'

// Fork（UI 一致性）：首頁、Inbox 頁等「蓋在工作區上」的頁面共用的外框與頁首（計數、空狀態改用 components/v3）。
// 頁面外框的位置與圓角由 page.tsx 量左側欄面板與工作區面板後寫進 --page-*，
// 所以不論面板是平貼（預設）還是卡片（自訂 CSS），頁面都跟工作區對齊。
import { useLayoutEffect, useRef, type ReactNode } from 'react'

import { cn } from '@/lib/utils'

export function PageSurface({ label, children, className, onDismiss }: {
  label: string
  children: ReactNode
  className?: string
  onDismiss?: () => void
}) {
  const surface = useRef<HTMLDivElement>(null)
  const focusOnOpen = Boolean(onDismiss)

  useLayoutEffect(() => {
    const node = surface.current
    const opener = document.activeElement
    if (!focusOnOpen || !node) return
    if (!node.contains(opener)) node.focus({ preventScroll: true })
    return () => {
      const active = document.activeElement
      if (opener instanceof HTMLElement && opener.isConnected && (active === document.body || node.contains(active))) {
        opener.focus({ preventScroll: true })
      }
    }
  }, [focusOnOpen])

  return (
    <div
      ref={surface}
      role="region"
      aria-label={label}
      tabIndex={onDismiss ? -1 : undefined}
      onKeyDown={onDismiss && (event => {
        // A Radix dialog/menu can portal out of this DOM subtree.
        if (event.key !== 'Escape' || event.defaultPrevented || event.nativeEvent.isComposing
          || !(event.target instanceof Node) || !event.currentTarget.contains(event.target)) return
        event.preventDefault()
        event.stopPropagation()
        onDismiss()
      })}
      // Fork（almanac ALMNC-122.2）：外框不捲動，只有各頁自己的內容區捲。用 overflow-clip 而不是 overflow-hidden：
      // hidden 仍是捲動容器，焦點移動或 scrollIntoView 會把它捲走（頁首跟著不見）；clip 完全不能捲。
      data-page-surface
      className={cn(
        'absolute top-(--page-top) right-(--page-right) bottom-(--page-bottom) left-(--page-left) z-30 flex flex-col overflow-clip rounded-(--page-radius) bg-card',
        className,
      )}
    >
      {children}
    </div>
  )
}

/** 頁首：標題與副標在左、動作在右，頁籤另起一列。Fork（ALMNC-22）：不放「回到工作區」，改用側欄檔案樹與 ⌘0。 */
export function PageHeader({ title, subtitle, children, tabs, actions }: {
  title: ReactNode
  subtitle?: ReactNode
  /** 標題與動作之間的額外控制。 */
  children?: ReactNode
  tabs?: ReactNode
  actions?: ReactNode
  /**
   * @deprecated Fork（almanac ALMNC-111.9）：Classic 的「回到工作區」按鈕已移除，這兩個屬性不再使用；
   * 呼叫端還在傳，第 3 段一起拿掉。
   */
  onBack?: () => void
  /** @deprecated 同 onBack。 */
  backShortcut?: string
}) {
  return (
    // ALMNC-79.2：單行 56px，和側欄品牌列同高、底線切齊；副標接在標題後、過長時截斷，頁籤另起一列。
    <header className="flex shrink-0 flex-col border-b border-line" data-page-header>
      <div className="flex h-14 min-w-0 items-center gap-3 px-5">
        <h1 className="shrink-0 text-ui-emphasis font-semibold tracking-tight text-ink">{title}</h1>
        {subtitle && <div className="min-w-0 truncate text-xs text-faint">{subtitle}</div>}
        {children && <div className="flex min-w-0 flex-1 items-center gap-2 overflow-x-auto">{children}</div>}
        {actions && <div className="ml-auto flex shrink-0 items-center gap-1">{actions}</div>}
      </div>
      {tabs && <div className="-mt-1 overflow-x-auto px-5 pb-2">{tabs}</div>}
    </header>
  )
}
