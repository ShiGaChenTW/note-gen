# Classic 介面移除紀錄（ALMNC-111.9）

2026-12-06 起 Almanac Notes 只有新介面（V3）。拿掉的是「新舊介面開關」與 fork 自己寫的 classic 分支；
上游 NoteGen 原本的舊畫面檔案依決定保留，不刪，方便之後合併上游。

- 舊使用者存的 `almanacUiMode === 'classic'`：啟動時遷移成 `'v3'`，主視窗提示一次「Classic 已移除」（`src/lib/fork-ui.ts`、`src/components/fork/ui-mode.tsx`）。
- 舊記錄資料、⌘K「舊記錄」檢視、`Wiki/` 檔案與 wiki 資料表、`wikiSemanticSearchEnabled` 設定都沒有動。
- 修改標示見 `docs/FORK-CHANGES.md` 2026-12-06 那一列。

## (a) 已不使用、但依決定保留的上游舊畫面檔案

這些檔案在 V3 已經沒有入口或不做事。保留原檔是為了減少和上游合併時的衝突；之後若確定不再跟上游，可以一起刪。

| 檔案 | 現況 |
|---|---|
| `src/app/core/main/editor/tab-bar.tsx` | 分頁列本體 V3 不用；只剩 `TabInfo` 型別的 re-export，14 個檔案從這裡 import 型別 |
| `src/app/core/main/sidebar-search.tsx` | 舊側欄搜尋，V3 不使用 |
| `src/components/wiki/wiki-settings-panel.tsx` | 舊 LLM Wiki 設定面板，V3 不使用 |
| `src/components/wiki/wiki-menu-items.tsx` | 舊 LLM Wiki 選單項目，V3 不使用 |
| `src/app/core/main/editor/folder/wiki-folder-view.tsx` | 舊 Wiki 資料夾專屬檢視，V3 不使用 |
| `src/lib/wiki/runtime.ts` | 舊 Wiki 背景執行，V3 不使用 |
| `src/app/core/setting/record/*` | 舊「記錄」設定分頁，V3 設定頁沒有入口 |
| `src/app/core/setting/template/*` | 舊「範本」設定分頁，V3 設定頁沒有入口 |
| `src/app/core/setting/memories/page.tsx` | 舊記憶管理頁，V3 設定頁沒有入口 |
| `src/components/app-sidebar.tsx` | 舊左側欄，V3 用 `src/app/core/main/sidebar-v3/` |
| `src/hooks/use-toolbar-shortcuts.ts` | 舊 ⌘1～⌘7 開記錄對話框的快捷鍵。V3 的 ⌘1～⌘7 是切頁（指令清單），新增資料源用 ⌘⇧N；標題列已不掛這個 hook，檔案內容還原成上游行為 |

fork 自己的檔案：`src/lib/knowledge-report/index.ts`（知識報告的舊排程與報告卡 store）已無引用，已刪除；
`knowledge-report/` 底下其他檔案仍被時間軸側欄與電子紙簡報使用，保留。

### 清理時順手改掉、但保留舊行為邊界的地方

- 快速記錄視窗（`src/app/quick-record/page.tsx`、`src/lib/shortcut/quick-record-text.ts`、`src/lib/quick-record-window.ts`）：一律存成資料源。
  記錄標籤選擇、建標籤與「存成記錄」的路徑已刪；舊視窗送來不帶 `target: 'source'` 的存檔請求會回 `invalid`，視窗重新準備後再送即可。
- 系統匣記錄動作（`trayRecordOpen`）一律打開新增資料源。

## (b) V3 不支援的外掛擴充點

以下擴充點只在 Classic 的畫面上有位置。外掛照樣可以宣告，但 V3 不會顯示：

| 擴充點 | V3 現況 |
|---|---|
| 外掛的編輯器分頁視圖（新分頁選單入口） | V3 沒有新分頁選單，看不到入口。外掛透過外掛 API（`src/lib/plugins/broker.ts`）自己呼叫打開分頁仍然可以 |
| 外掛分頁的「重新啟動」 | 這個動作在舊分頁列上，V3 沒有 |
| 分頁右鍵選單的外掛項目（`tab/context`） | 舊分頁列的右鍵選單才有，V3 不顯示 |
| 標題列中間位置（`title-bar-center`） | macOS 的 V3 不畫全寬標題列（右欄是自己的頂列），所以沒有這個位置；Windows／Linux 的標題列照舊 |

repo 裡目前沒有外掛開發者文件（`git grep -l "tab/context" -- docs '*.md'` 沒有結果），所以只記在這裡。
