'use client'

import { useEffect } from 'react'
import { useUiModeStore } from '@/lib/fork-ui'
import { offerTodaySlots } from '@/lib/timeslots/service'
import useSettingStore, { useSettingsHydrationStore } from '@/stores/setting'

export function SlotService() {
  const ready = useSettingsHydrationStore(state => state.status === 'ready')
  const uiReady = useUiModeStore(state => state.loaded)
  const workspace = useSettingStore(state => state.workspacePath)

  useEffect(() => {
    if (!ready || !uiReady) return
    const check = () => void offerTodaySlots()
    check()
    window.addEventListener('focus', check)
    const timer = window.setInterval(check, 5 * 60_000)
    return () => {
      window.removeEventListener('focus', check)
      window.clearInterval(timer)
    }
  }, [ready, uiReady, workspace])

  return null
}
