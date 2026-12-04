// Fork（almanac ALMNC-122.2）：V3「外框不捲動，各區自帶捲動容器」的 DOM 檢查，E2E 與單元測試共用。
// scrollLayersOf 會整個被 Playwright 的 page.evaluate 序列化到瀏覽器裡執行，
// 所以函式內不能引用這個檔案的其他宣告或任何 import；判斷規則和下面的 isScrollLayer 保持一致。

/** 這一層現在是否「真的在捲」：overflow-y 允許捲動，而且內容比可視高度高。 */
export function isScrollLayer(overflowY: string, scrollHeight: number, clientHeight: number): boolean {
  return (overflowY === 'auto' || overflowY === 'scroll') && scrollHeight > clientHeight + 1
}

export interface ScrollLayerInfo {
  /** 標籤名稱與可辨識的屬性，方便 E2E 失敗時看出是哪一層。 */
  label: string
  scrollTop: number
}

/**
 * 從 target 往上走到 document，列出每一層「真的在捲」的容器（由內而外）。
 * document.scrollingElement 只要捲動過或內容超出視窗也算一層，外框不該出現在結果裡。
 */
export function scrollLayersOf(target: Element): ScrollLayerInfo[] {
  const layers: ScrollLayerInfo[] = []
  const describe = (element: Element) => {
    const id = element.id ? `#${element.id}` : ''
    const testId = element.getAttribute('data-testid')
    const aria = element.getAttribute('aria-label')
    return `${element.tagName.toLowerCase()}${id}${testId ? `[data-testid=${testId}]` : ''}${aria ? `[aria-label=${aria}]` : ''}`
  }
  const root = target.ownerDocument.scrollingElement
  for (let element: Element | null = target; element; element = element.parentElement) {
    if (element === root) break
    const overflowY = getComputedStyle(element).overflowY
    const scrolls = (overflowY === 'auto' || overflowY === 'scroll') && element.scrollHeight > element.clientHeight + 1
    if (scrolls) layers.push({ label: describe(element), scrollTop: element.scrollTop })
  }
  if (root && (root.scrollTop > 0 || root.scrollHeight > root.clientHeight + 1)) {
    layers.push({ label: 'document', scrollTop: root.scrollTop })
  }
  return layers
}
