'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { v3PageHref, type V3Page } from '@/lib/sidebar-v3/routes'

export function LegacyV3Redirect({ page }: { page: V3Page | undefined }) {
  const router = useRouter()

  // Fork（almanac ALMNC-111.9）：Classic 已移除，不用等介面模式載入，舊網址直接轉到對應的 V3 頁
  useEffect(() => {
    router.replace(page ? v3PageHref(page) : '/core/main')
  }, [page, router])

  return null
}
