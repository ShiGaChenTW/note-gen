'use client'
import { Store } from '@tauri-apps/plugin-store'
import { useRouter  } from 'next/navigation'
import { useEffect } from 'react'
import { isMobileDevice } from '@/lib/check'
import { resolveStoredV3Page, v3PageHref } from '@/lib/sidebar-v3/routes'

export default function Home() {
  const router = useRouter()
  async function init() {
    const store = await Store.load('store.json')
    let currentPage = await store.get<string>('currentPage')
    const mobile = isMobileDevice()
    const v3Page = mobile ? undefined : resolveStoredV3Page(currentPage)
    // Fork（almanac ALMNC-111.9）：Classic 已移除，記得的 V3 頁直接開，不再看介面模式
    if (v3Page) {
      router.push(v3PageHref(v3Page))
      return
    }
    if (currentPage?.startsWith('/core/knowledge') || currentPage?.startsWith('/mobile/knowledge')) {
      currentPage = mobile ? '/mobile/chat' : '/core/main'
      await store.set('currentPage', currentPage)
      await store.save()
    }
    
    if (mobile) {
      // 移动端逻辑
      if (currentPage?.includes('/mobile')) {
        router.push(currentPage || '/mobile/chat')
      } else {
        router.push('/mobile/chat')
      }
    } else {
      // PC 端逻辑：将旧路径重定向到新的 /core/main
      if (
        currentPage === '/core/article' ||
        currentPage === '/core/record' ||
        currentPage === '/core/search'
      ) {
        currentPage = '/core/main'
        await store.set('currentPage', '/core/main')
        await store.save()
      }
      
      if (!currentPage?.includes('/mobile')) {
        router.push(currentPage || '/core/main')
      } else {
        router.push('/core/main')
      }
    }
  }
  useEffect(() => {
    init()
  }, [])
}
