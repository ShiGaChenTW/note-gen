'use client'

// Fork（almanac ALMNC-109）：A2UI 即時頁面的畫面。MessageProcessor（@a2ui/web_core）收訊息、A2uiSurface（@a2ui/react）畫出來。
import { Component, type ComponentProps, type ReactNode, useEffect, useState } from 'react'
import { A2uiSurface } from '@a2ui/react'
import { type ActionPayload, type ComponentApi, MessageProcessor } from '@a2ui/web_core'
import { liveA2uiCatalog } from './catalog'
import type { LivePage } from './page-file'
import { type LivePageQueryRunner, resolveDataSources } from './vault'

export type LivePageRenderer = MessageProcessor<ComponentApi>
type ReactSurface = ComponentProps<typeof A2uiSurface>['surface']

/** 建立畫面用的 processor。問題卡等的 action 只交給 onAction，不會送去任何 agent，也不會寫筆記。 */
export function createLivePageRenderer(onAction: (action: ActionPayload) => void): LivePageRenderer {
  return new MessageProcessor<ComponentApi>([liveA2uiCatalog], onAction)
}

/** 把頁面訊息套到 renderer，再依資料來源查詢、以 updateDataModel 填入最新資料。回傳查詢失敗的資料來源。 */
export async function showLivePage(renderer: LivePageRenderer, page: LivePage, query: LivePageQueryRunner) {
  if (!renderer.model.surfacesMap.has(page.surfaceId)) renderer.processMessages(page.messages as never)
  return fillLivePageData(renderer, page, query)
}

export async function fillLivePageData(renderer: LivePageRenderer, page: LivePage, query: LivePageQueryRunner) {
  const { messages, errors } = await resolveDataSources(page, query)
  if (messages.length && renderer.model.surfacesMap.has(page.surfaceId)) renderer.processMessages(messages as never)
  return errors
}

class SurfaceErrorBoundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children
  }
}

export function LivePageSurface({ renderer, fallback = null }: { renderer: LivePageRenderer; fallback?: ReactNode }) {
  // 元件目錄的型別在 catalog.tsx 轉成 ComponentApi；畫面這裡再轉回 @a2ui/react 要的型別。
  const list = () => [...renderer.model.surfacesMap.values()] as unknown as ReactSurface[]
  const [surfaces, setSurfaces] = useState(list)
  useEffect(() => {
    const sync = () => setSurfaces(list())
    sync()
    const created = renderer.onSurfaceCreated(sync)
    const deleted = renderer.onSurfaceDeleted(sync)
    return () => {
      created.unsubscribe()
      deleted.unsubscribe()
    }
  }, [renderer])
  return (
    <SurfaceErrorBoundary fallback={fallback}>
      {surfaces.map(surface => <A2uiSurface key={surface.id} surface={surface} />)}
    </SurfaceErrorBoundary>
  )
}
