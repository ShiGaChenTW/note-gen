'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { useUiModeStore } from '@/lib/fork-ui'
import { v3PageHref, type V3Page } from '@/lib/sidebar-v3/routes'

export function LegacyV3Redirect({ page }: { page: V3Page | undefined }) {
  const router = useRouter()
  const loaded = useUiModeStore(state => state.loaded)
  const mode = useUiModeStore(state => state.mode)

  useEffect(() => {
    if (loaded) router.replace(mode === 'v3' && page ? v3PageHref(page) : '/core/main')
  }, [loaded, mode, page, router])

  return null
}
