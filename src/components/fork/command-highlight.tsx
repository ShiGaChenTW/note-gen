'use client'

// Fork（almanac P0-c）：命令面板的選中底用 framer-motion layoutId 在項目間滑動（spring 360/32/0.6）。
// cmdk 在選中的項目上設 data-selected；這裡用 MutationObserver 讀它，不必知道項目的 value。
// 只在 Dialog 裡的面板啟用（彈出式選單維持上游的靜態選中底）。
import { createContext, useContext, useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { LayoutGroup, motion, useReducedMotion } from 'framer-motion'

const ScopeContext = createContext<string | null>(null)

export function CommandHighlightScope({ children }: { children: ReactNode }) {
  const id = useId()
  return (
    <ScopeContext.Provider value={id}>
      <LayoutGroup id={id}>{children}</LayoutGroup>
    </ScopeContext.Provider>
  )
}

export function CommandItemHighlight() {
  const scope = useContext(ScopeContext)
  const reduce = useReducedMotion()
  const marker = useRef<HTMLSpanElement>(null)
  const [selected, setSelected] = useState(false)
  const [inDialog, setInDialog] = useState(false)

  useEffect(() => {
    const item = marker.current?.parentElement
    if (!item) return
    setInDialog(Boolean(item.closest('[data-slot="dialog-content"]')))
    const read = () => setSelected(item.getAttribute('data-selected') === 'true')
    read()
    const observer = new MutationObserver(read)
    observer.observe(item, { attributes: true, attributeFilter: ['data-selected'] })
    return () => observer.disconnect()
  }, [])

  const showHighlight = scope && inDialog && selected
  // Fork（almanac 命令面板評審）：選中底和面板底對比不到 3:1，左邊加一條 muted-ink 細條當選取記號
  const highlightClass = 'absolute inset-0 -z-10 rounded-md bg-active before:absolute before:inset-y-1.5 before:left-0.5 before:w-0.5 before:rounded-full before:bg-muted-ink'

  return (
    <>
      <span ref={marker} hidden />
      {showHighlight && reduce && <span aria-hidden className={highlightClass} />}
      {showHighlight && !reduce && (
        <motion.span
          layoutId="command-highlight"
          aria-hidden
          className={highlightClass}
          transition={{ type: 'spring', stiffness: 360, damping: 32, mass: 0.6 }}
        />
      )}
    </>
  )
}
