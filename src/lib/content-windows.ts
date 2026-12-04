// Fork（almanac ALMNC-122.12）：在新視窗打開提案或筆記。
// - 視窗 label 由目標推導（同一篇筆記、同一則提案永遠得到同一個 label，只含安全字元），開之前先找既有視窗，找到就聚焦，不開第二個。
// - 筆記沿用既有的獨立編輯視窗（editor-windows.ts、/editor-window）；這裡只補提案視窗（/proposal-window）。
// - 提案視窗只顯示主視窗交過來的快照（唯讀）；接受、略過送回主視窗執行（主視窗持有工作台的狀態與復原紀錄，
//   兩個視窗各自改資料會互相蓋掉），見 proposal-window-protocol.ts。
import { checkIsTauri } from '@/lib/check'
import type { WorkbenchCard } from '@/lib/workbench/cards'

export const PROPOSAL_WINDOW_PREFIX = 'proposal'
export const PROPOSAL_WINDOW_STORE = 'proposal-windows.json'

/** 32 位元 FNV-1a，轉成 8 位十六進位；只用來讓不同目標的 label 不撞，不做安全用途。 */
export function shortHash(text: string): string {
  let hash = 0x811c9dc5
  for (const char of text) {
    const code = char.codePointAt(0) ?? 0
    hash ^= code
    hash = Math.imul(hash, 0x01000193) >>> 0
  }
  return hash.toString(16).padStart(8, '0')
}

/**
 * 由目標推導視窗 label：`<prefix>-<可讀片段>-<雜湊>`。可讀片段只留英數、底線、連字號（其他字元換成底線、最長 32 字），
 * 雜湊用完整目標字串算，所以片段相同的兩個目標也不會撞。Tauri 的 label 只接受英數與 -/:_，這裡只用其中最保守的。
 */
export function windowLabelFor(prefix: string, target: string): string {
  const readable = target.normalize('NFC').replace(/[^A-Za-z0-9_-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 32)
  return [prefix, readable, shortHash(target.normalize('NFC'))].filter(Boolean).join('-')
}

export function proposalWindowLabel(cardKey: string): string {
  return windowLabelFor(PROPOSAL_WINDOW_PREFIX, cardKey)
}

/** 提案視窗的快照：開窗當下工作台那張卡（純資料，可以存進 Tauri store）。 */
export interface ProposalWindowSnapshot {
  version: 1
  label: string
  card: WorkbenchCard
  commanderName: string
  openedAt: number
}

export function isProposalWindowSnapshot(value: unknown): value is ProposalWindowSnapshot {
  if (!value || typeof value !== 'object') return false
  const snapshot = value as Partial<ProposalWindowSnapshot>
  return snapshot.version === 1
    && typeof snapshot.label === 'string'
    && Boolean(snapshot.card && typeof snapshot.card.key === 'string' && typeof snapshot.card.title === 'string')
}

/** 哪些工作台卡片可以在新視窗打開：單一提案（批次卡、整批檢查、研究提案有自己的完整畫面，留在工作台）。 */
export function canOpenProposalWindow(card: WorkbenchCard): boolean {
  return card.kind === 'proposal' && Boolean(card.decide) && !card.decide?.researchReview && !card.batch?.length
}

interface WindowLike {
  label: string
  show: () => Promise<void>
  unminimize: () => Promise<void>
  setFocus: () => Promise<void>
}

/** 已經開著就拉到前面；回傳有沒有找到。 */
export async function focusExistingWindow(windows: readonly WindowLike[], label: string): Promise<boolean> {
  const existing = windows.find(window => window.label === label)
  if (!existing) return false
  await existing.show()
  await existing.unminimize()
  await existing.setFocus()
  return true
}

export async function loadProposalWindowSnapshot(label: string): Promise<ProposalWindowSnapshot | null> {
  const { Store } = await import('@tauri-apps/plugin-store')
  const store = await Store.load(PROPOSAL_WINDOW_STORE)
  const value = await store.get<unknown>(label)
  return isProposalWindowSnapshot(value) ? value : null
}

export async function removeProposalWindowSnapshot(label: string): Promise<void> {
  const { Store } = await import('@tauri-apps/plugin-store')
  const store = await Store.load(PROPOSAL_WINDOW_STORE)
  await store.delete(label)
  await store.save()
}

const openingLabels = new Set<string>()

/**
 * 在新視窗打開一張提案。同一張提案已經開著：更新快照後聚焦既有視窗（回 'focused'）；否則開新視窗（回 'created'）。
 * 不在桌面 App、或這張卡不能開新視窗時回 'unavailable'。
 */
export async function openProposalWindow(card: WorkbenchCard, commanderName: string): Promise<'created' | 'focused' | 'unavailable'> {
  if (!checkIsTauri() || !canOpenProposalWindow(card)) return 'unavailable'
  const label = proposalWindowLabel(card.key)
  if (openingLabels.has(label)) return 'focused'
  openingLabels.add(label)
  try {
    const [{ WebviewWindow, getAllWebviewWindows }, { Store }] = await Promise.all([
      import('@tauri-apps/api/webviewWindow'),
      import('@tauri-apps/plugin-store'),
    ])
    const store = await Store.load(PROPOSAL_WINDOW_STORE)
    const snapshot: ProposalWindowSnapshot = { version: 1, label, card, commanderName, openedAt: Date.now() }
    await store.set(label, snapshot)
    await store.save()
    if (await focusExistingWindow(await getAllWebviewWindows(), label)) return 'focused'

    const proposalWindow = new WebviewWindow(label, {
      url: `/proposal-window?label=${encodeURIComponent(label)}`,
      title: card.title,
      width: 720,
      height: 640,
      center: true,
      dragDropEnabled: false,
      titleBarStyle: 'overlay',
    })
    return await new Promise<'created' | 'focused' | 'unavailable'>((resolve) => {
      void proposalWindow.once('tauri://created', () => resolve('created'))
      void proposalWindow.once('tauri://error', async () => {
        // 同一個 label 剛好被別處開好了（例如連按兩下）：聚焦它；真的開不了才清掉快照。
        if (await focusExistingWindow(await getAllWebviewWindows(), label)) return resolve('focused')
        await store.delete(label)
        await store.save()
        resolve('unavailable')
      })
    })
  } finally {
    openingLabels.delete(label)
  }
}
