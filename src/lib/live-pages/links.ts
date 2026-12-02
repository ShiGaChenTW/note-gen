// Fork（almanac ALMNC-110.1）：OpenUI 連結只接受兩種目標——筆記庫裡看得見的 Markdown 筆記相對路徑，或 https 網址。
// 其他（javascript:、file:、隱藏資料夾、越界路徑）一律當成無效，不顯示成可點的連結。
export type LinkKind = 'note' | 'url'

export function linkKind(target: string): LinkKind | null {
  if (!target || target.length > 512 || /\p{Cc}/u.test(target)) return null
  if (/^https:\/\//i.test(target)) {
    try {
      return new URL(target).protocol === 'https:' ? 'url' : null
    } catch {
      return null
    }
  }
  if (/[:\\]/.test(target) || !/\.md$/i.test(target)) return null
  return target.split('/').every(part => part && !part.startsWith('.')) ? 'note' : null
}
