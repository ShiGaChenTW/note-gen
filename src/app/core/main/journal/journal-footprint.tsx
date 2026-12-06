'use client'

// Fork（almanac ALMNC-111.4）：日誌頁月曆下方的「本週足跡」，可收合（預設展開，收合狀態記在這台電腦）。
// 資料照舊由 ActivityTracker 在背景記錄（home-service 掛載），這裡只讀，圖表和首頁卡片共用 FootprintChart。
import { useState } from 'react'
import { ChevronDown, ChevronRight } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { FootprintChart } from '../home/cards/footprint-card'

export const JOURNAL_FOOTPRINT_KEY = 'almanac:journal-footprint-collapsed'

function readCollapsed(): boolean {
  try { return window.localStorage.getItem(JOURNAL_FOOTPRINT_KEY) === '1' } catch { return false }
}

export function JournalFootprint() {
  const t = useTranslations('home.footprint')
  const [collapsed, setCollapsed] = useState(readCollapsed)
  const toggle = () => {
    const next = !collapsed
    setCollapsed(next)
    try { window.localStorage.setItem(JOURNAL_FOOTPRINT_KEY, next ? '1' : '0') } catch { /* 沒有 localStorage 就只記在這次 */ }
  }
  const Chevron = collapsed ? ChevronRight : ChevronDown
  return (
    <section aria-labelledby="journal-footprint" className="shrink-0 border-b border-line-soft px-4 py-2">
      <h2 className="text-xs font-medium text-muted-ink">
        <button
          id="journal-footprint"
          type="button"
          aria-expanded={!collapsed}
          aria-controls="journal-footprint-chart"
          onClick={toggle}
          className="-mx-1 flex h-6 cursor-pointer items-center gap-1 rounded-(--r-ctl) px-1 outline-none hover:bg-hover hover:text-ink focus-visible:ring-1 focus-visible:ring-ink/60"
        >
          <Chevron className="size-3.5" aria-hidden />{t('title')}
        </button>
      </h2>
      <div id="journal-footprint-chart" hidden={collapsed}>
        {!collapsed && <FootprintChart className="mt-1" />}
      </div>
    </section>
  )
}
