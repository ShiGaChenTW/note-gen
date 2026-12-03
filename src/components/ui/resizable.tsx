"use client"

import * as React from "react"
import * as ResizablePrimitive from "react-resizable-panels"
import { ChevronLeft, ChevronRight } from "lucide-react"

import { cn } from "@/lib/utils"
import { useUiV3 } from "@/lib/fork-ui"
import { keyboardWidth } from "@/hooks/use-drag-width"

const COLLAPSED_HANDLE_HIDE_DELAY = 1_000

/** classic 介面的藥丸：維持原本的 width／height／margin 動畫（ALMNC-56 AC #3：classic 外觀不變）。 */
function classicCollapsedPillClassName(expandDirection: "left" | "right" | undefined, hintVisible: boolean): string {
  const position =
    expandDirection === "right"
      ? hintVisible
        ? "ml-6"
        : "-ml-4 group-hover/resize-handle:ml-6 group-focus-visible/resize-handle:ml-6"
      : expandDirection === "left"
        ? hintVisible
          ? "-ml-6"
          : "ml-4 group-hover/resize-handle:-ml-6 group-focus-visible/resize-handle:-ml-6"
        : undefined
  return cn(
    "absolute top-1/2 left-1/2 z-10 h-10 w-3 -translate-x-1/2 -translate-y-1/2 scale-y-100 rounded-full border border-background bg-muted-foreground/60 shadow-md transition-[width,height,margin,transform,background-color,box-shadow] duration-200 group-hover/resize-handle:h-20 group-hover/resize-handle:w-7 group-hover/resize-handle:bg-muted-foreground/75 group-hover/resize-handle:shadow-lg group-focus-visible/resize-handle:h-20 group-focus-visible/resize-handle:w-7 group-focus-visible/resize-handle:bg-muted-foreground/75",
    position
  )
}

/**
 * 收起的面板旁那顆可以點開的把手（藥丸）。Fork（almanac ALMNC-56.7，RPT-2026-009 P08）：
 * V3 的放大與左右滑出改用 transform（scale、translate）做動畫，不再動 width、height、margin，滑過時不會每幀重算版面。
 * 藥丸固定是放大後的 28×80 px，平常縮成 12×40 px（scale 0.43 × 0.5）；水平位置用 translate 推出去。
 * classic 介面維持原本的樣子（ALMNC-56 AC #3）。
 */
export function collapsedPillClassName(expandDirection: "left" | "right" | undefined, hintVisible: boolean, v3 = true): string {
  if (!v3) return classicCollapsedPillClassName(expandDirection, hintVisible)
  const base =
    "absolute top-1/2 left-1/2 z-10 h-20 w-7 -translate-y-1/2 scale-x-[0.43] scale-y-50 rounded-full border border-background bg-muted-foreground/60 shadow-md transition-[translate,scale,background-color,box-shadow] duration-200 group-hover/resize-handle:scale-100 group-hover/resize-handle:bg-muted-foreground/75 group-hover/resize-handle:shadow-lg group-focus-visible/resize-handle:scale-100 group-focus-visible/resize-handle:bg-muted-foreground/75"
  // 原本的 ml-6／-ml-4（右）與 -ml-6／ml-4（左）改成同樣距離的 translate（class 要寫完整，Tailwind 才掃得到）。
  const position =
    expandDirection === "right"
      ? hintVisible
        ? "translate-x-[calc(-50%_+_1.5rem)]"
        : "translate-x-[calc(-50%_-_1rem)] group-hover/resize-handle:translate-x-[calc(-50%_+_1.5rem)] group-focus-visible/resize-handle:translate-x-[calc(-50%_+_1.5rem)]"
      : expandDirection === "left"
        ? hintVisible
          ? "translate-x-[calc(-50%_-_1.5rem)]"
          : "translate-x-[calc(-50%_+_1rem)] group-hover/resize-handle:translate-x-[calc(-50%_-_1.5rem)] group-focus-visible/resize-handle:translate-x-[calc(-50%_-_1.5rem)]"
        : "-translate-x-1/2"
  return cn(base, position)
}

/**
 * 以像素調寬的分隔線（ALMNC-122.3）。react-resizable-panels v4 內建 role="separator"、tabIndex、方向鍵與 Home／End，
 * 但每次 5%、aria-value* 是百分比，可收合的面板按 Home 會直接收起。給了 pxResize 就改成：
 * 左右鍵 16px（Shift 48px）、Home／End 到 min／max，aria-valuenow／min／max 以 px 表示。Enter（收合／展開）等其他鍵仍交給函式庫。
 */
export type SeparatorPxResize = {
  /** 分隔線左（上）側面板目前的寬度，px */
  valueNow: number
  min: number
  max: number
  onResize: (px: number) => void
}

const PX_ARIA_ATTRIBUTES = ["aria-valuenow", "aria-valuemin", "aria-valuemax"] as const

/** 處理分隔線上的一個 keydown；攔下時回傳 true（已 preventDefault，函式庫看到 defaultPrevented 就不再處理）。 */
export function handleSeparatorPxKeyDown(event: KeyboardEvent, pxResize: SeparatorPxResize): boolean {
  if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return false
  const next = keyboardWidth(event.key, event.shiftKey, pxResize.valueNow, pxResize.min, pxResize.max)
  if (next === null) return false
  event.preventDefault()
  if (next !== Math.round(pxResize.valueNow)) pxResize.onResize(next)
  return true
}

function usePxSeparator(element: HTMLDivElement | null, pxResize: SeparatorPxResize | undefined) {
  const latest = React.useRef(pxResize)
  React.useLayoutEffect(() => { latest.current = pxResize })

  // 函式庫的 keydown 是直接掛在分隔線元素上（非 capture）；同一元素上 capture 的監聽先執行，先攔下就好。
  const enabled = pxResize !== undefined
  React.useEffect(() => {
    if (!element || !enabled) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (latest.current) handleSeparatorPxKeyDown(event, latest.current)
    }
    element.addEventListener("keydown", onKeyDown, { capture: true })
    return () => element.removeEventListener("keydown", onKeyDown, { capture: true })
  }, [element, enabled])

  // 函式庫在 props 之後才寫 aria-value*（百分比），用 props 蓋不掉；寫回 px，函式庫重寫時再寫一次。
  const valueNow = pxResize ? String(Math.round(pxResize.valueNow)) : undefined
  const valueMin = pxResize ? String(Math.round(pxResize.min)) : undefined
  const valueMax = pxResize ? String(Math.round(pxResize.max)) : undefined
  React.useLayoutEffect(() => {
    if (!element || valueNow === undefined || valueMin === undefined || valueMax === undefined) return
    const wanted: Record<(typeof PX_ARIA_ATTRIBUTES)[number], string> = {
      "aria-valuenow": valueNow,
      "aria-valuemin": valueMin,
      "aria-valuemax": valueMax,
    }
    const apply = () => {
      for (const name of PX_ARIA_ATTRIBUTES) {
        if (element.getAttribute(name) !== wanted[name]) element.setAttribute(name, wanted[name])
      }
    }
    apply()
    const observer = new MutationObserver(apply)
    observer.observe(element, { attributes: true, attributeFilter: [...PX_ARIA_ATTRIBUTES] })
    return () => observer.disconnect()
  }, [element, valueNow, valueMin, valueMax])
}

function ResizablePanelGroup({
  className,
  ...props
}: ResizablePrimitive.GroupProps) {
  return (
    <ResizablePrimitive.Group
      data-slot="resizable-panel-group"
      className={cn(
        "flex h-full w-full aria-[orientation=vertical]:flex-col",
        className
      )}
      {...props}
    />
  )
}

function ResizablePanel({ ...props }: ResizablePrimitive.PanelProps) {
  return <ResizablePrimitive.Panel data-slot="resizable-panel" {...props} />
}

function ResizableHandle({
  withHandle,
  collapsed = false,
  expandDirection,
  collapsedTriggerClassName,
  pxResize,
  elementRef,
  className,
  onClick,
  onPointerDown,
  onPointerEnter,
  onPointerLeave,
  onPointerUp,
  ...props
}: ResizablePrimitive.SeparatorProps & {
  withHandle?: boolean
  collapsed?: boolean
  expandDirection?: "left" | "right"
  collapsedTriggerClassName?: string
  pxResize?: SeparatorPxResize
}) {
  const [separatorElement, setSeparatorElement] = React.useState<HTMLDivElement | null>(null)
  const mergedElementRef = React.useCallback((node: HTMLDivElement | null) => {
    setSeparatorElement(node)
    if (typeof elementRef === "function") elementRef(node)
    else if (elementRef) (elementRef as React.MutableRefObject<HTMLDivElement | null>).current = node
  }, [elementRef])
  usePxSeparator(separatorElement, pxResize)
  const pointerStartRef = React.useRef<{ x: number; y: number } | null>(null)
  const suppressClickRef = React.useRef(false)
  const hideTimerRef = React.useRef<number | null>(null)
  const [collapsedHintVisible, setCollapsedHintVisible] = React.useState(collapsed)
  const ExpandIcon = expandDirection === "left" ? ChevronLeft : ChevronRight
  const isV3 = useUiV3()

  const clearHideTimer = React.useCallback(() => {
    if (hideTimerRef.current !== null) {
      window.clearTimeout(hideTimerRef.current)
      hideTimerRef.current = null
    }
  }, [])

  const scheduleHideTimer = React.useCallback(() => {
    clearHideTimer()
    hideTimerRef.current = window.setTimeout(() => {
      hideTimerRef.current = null
      setCollapsedHintVisible(false)
    }, COLLAPSED_HANDLE_HIDE_DELAY)
  }, [clearHideTimer])

  React.useEffect(() => {
    clearHideTimer()
    if (collapsed) {
      setCollapsedHintVisible(true)
      scheduleHideTimer()
    } else {
      setCollapsedHintVisible(false)
    }

    return clearHideTimer
  }, [clearHideTimer, collapsed, scheduleHideTimer])

  return (
    <ResizablePrimitive.Separator
      data-slot="resizable-handle"
      elementRef={mergedElementRef}
      className={cn(
        "group/resize-handle relative z-10 flex w-px touch-none items-center justify-center bg-border ring-offset-background transition-colors after:absolute after:inset-y-0 after:left-1/2 after:w-2 after:-translate-x-1/2 focus-visible:ring-1 focus-visible:ring-ring focus-visible:outline-hidden aria-[orientation=horizontal]:h-px aria-[orientation=horizontal]:w-full aria-[orientation=horizontal]:after:left-0 aria-[orientation=horizontal]:after:h-1 aria-[orientation=horizontal]:after:w-full aria-[orientation=horizontal]:after:translate-x-0 aria-[orientation=horizontal]:after:-translate-y-1/2 [&[aria-orientation=horizontal]>div]:rotate-90",
        collapsed &&
          expandDirection === "right" &&
          "after:left-0 after:w-8 after:translate-x-0",
        collapsed &&
          expandDirection === "left" &&
          "after:right-0 after:left-auto after:w-8 after:translate-x-0",
        collapsed && "pointer-events-none",
        // Fork（almanac ALMNC-62）：v3 抓取範圍 8px、滑過與拖曳時分隔線變深，看得出可以拖
        isV3 && !collapsed && "cursor-col-resize hover:bg-muted-foreground/50 data-[separator=active]:bg-muted-foreground/70",
        className
      )}
      onPointerDown={(event) => {
        pointerStartRef.current = { x: event.clientX, y: event.clientY }
        suppressClickRef.current = false
        onPointerDown?.(event)
      }}
      onPointerEnter={(event) => {
        if (collapsed) {
          clearHideTimer()
          setCollapsedHintVisible(true)
        }
        onPointerEnter?.(event)
      }}
      onPointerLeave={(event) => {
        if (collapsed) {
          scheduleHideTimer()
        }
        onPointerLeave?.(event)
      }}
      onPointerUp={(event) => {
        const start = pointerStartRef.current
        if (start) {
          const distance = Math.hypot(event.clientX - start.x, event.clientY - start.y)
          suppressClickRef.current = distance > 3
        }
        pointerStartRef.current = null
        onPointerUp?.(event)
      }}
      onClick={(event) => {
        if (suppressClickRef.current) {
          suppressClickRef.current = false
          event.preventDefault()
          event.stopPropagation()
          return
        }
        onClick?.(event)
      }}
      {...props}
    >
      {withHandle && collapsed && (
        <div
          className={cn(
            "pointer-events-auto absolute inset-y-0 left-1/2 w-8 -translate-x-1/2",
            collapsedTriggerClassName
          )}
        >
          <div
            data-collapsed="true"
            className={collapsedPillClassName(expandDirection, collapsedHintVisible, isV3)}
          >
            {expandDirection ? (
              <ExpandIcon
                aria-hidden="true"
                className="absolute top-1/2 left-1/2 size-5 -translate-x-1/2 -translate-y-1/2 stroke-[2.5] text-background opacity-0 transition-opacity duration-150 group-hover/resize-handle:opacity-100 group-focus-visible/resize-handle:opacity-100"
              />
            ) : null}
          </div>
        </div>
      )}
    </ResizablePrimitive.Separator>
  )
}

export { ResizableHandle, ResizablePanel, ResizablePanelGroup }
