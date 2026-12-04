// Fork（almanac ALMNC-122.11）：工作台的「段落焦點模式」單鍵。
// 焦點在展開提案的某一段上（點那一段或用 Tab 移進去）就是段落焦點模式：J／K（↓／↑）換段、A 接受這段、S 略過這段、R 退回上一次套用。
// 只在這個模式生效：焦點在卡片清單上時 A 仍是接受整張、S 仍是先放著、J／K 仍是換卡片、R 仍是重試（ACTION_KEY 不變）。
// 鍵位是提議值，Scott 在 UAT 確認後才定案（ALMNC-122.11 AC #5）。

export type HunkKeyAction = 'next' | 'prev' | 'accept' | 'skip' | 'revert'

const HUNK_KEYS: Readonly<Record<string, HunkKeyAction>> = {
  j: 'next', arrowdown: 'next',
  k: 'prev', arrowup: 'prev',
  a: 'accept', s: 'skip', r: 'revert',
}

/** KeyboardEvent.key（大小寫不拘）→ 段落焦點模式的動作；不是這個模式的鍵回傳 null（照卡片清單層處理）。 */
export function hunkKeyAction(key: string): HunkKeyAction | null {
  return HUNK_KEYS[key.toLowerCase()] ?? null
}

export interface HunkFocus {
  cardKey: string
  index: number
  element: HTMLElement
}

/** 焦點所在的那一段（[data-hunk]，在某張卡 [data-card] 裡）；不在任何一段上回傳 null。 */
export function hunkFocusOf(target: EventTarget | null): HunkFocus | null {
  if (typeof HTMLElement === 'undefined' || !(target instanceof HTMLElement)) return null
  const element = target.closest<HTMLElement>('[data-hunk]')
  const cardKey = element?.closest<HTMLElement>('[data-card]')?.dataset.card
  const index = Number(element?.dataset.hunk)
  return element && cardKey !== undefined && Number.isInteger(index) ? { cardKey, index, element } : null
}

/** 移到同一張卡的上一段／下一段（到頭就停），焦點跟著移過去。回傳移到的那一段。 */
export function moveHunkFocus(focus: HunkFocus, delta: number): HTMLElement | null {
  const card = focus.element.closest<HTMLElement>('[data-card]')
  const all = Array.from(card?.querySelectorAll<HTMLElement>('[data-hunk]') ?? [])
  const at = all.indexOf(focus.element)
  const next = all[Math.max(0, Math.min(all.length - 1, at + delta))]
  if (!next) return null
  next.focus({ preventScroll: true })
  next.scrollIntoView?.({ block: 'nearest' })
  return next
}
