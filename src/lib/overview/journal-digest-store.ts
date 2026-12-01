'use client'

// Fork（almanac ALMNC-113.2）：今日誌整理的畫面狀態與實際 I/O。
// - load：打開總覽只讀本機快取，不重跑。
// - refresh：「重新整理」按鈕與日誌存檔後 2 分鐘的去抖（JournalDigestService）都呼叫這裡；同一時間只跑一次。
//   auto（去抖觸發）時，快取裡的整理已經涵蓋目前的日誌版本就不重跑。
// 依賴都在 refresh 裡延遲載入，總覽與測試不必載入模型、資料庫、收集。
import { create } from 'zustand'
import { readDigestCache, writeDigestCache, type DigestCacheRecord } from './journal-digest-cache'
import {
  DIGEST_COLLECT_PREFIX, normalizeSentence, runJournalDigest, sentenceKey, type DigestCommander, type DigestDeps, type DigestEntry,
} from './journal-digest'

export interface DigestLabels {
  /** 工作台提案卡上「來自…」的名稱，例如「Mia · 指揮官 · 今日誌整理」。 */
  origin: (commander: DigestCommander) => string
}

export interface DigestRefreshOptions {
  labels: DigestLabels
  /** 去抖觸發：快取已涵蓋目前的日誌版本就不重跑。 */
  auto?: boolean
}

interface JournalDigestState {
  workspace: string
  date: string
  entry: DigestEntry | null
  running: boolean
  /** 讀這個工作區、這一天的快取（不呼叫模型）。 */
  load: (workspace: string, date: string) => void
  refresh: (options: DigestRefreshOptions) => Promise<void>
}

let inflight: Promise<void> | null = null

async function defaultDeps(labels: DigestLabels, onSave: (entry: DigestEntry) => void): Promise<{ deps: DigestDeps, workspace: string, record: DigestCacheRecord }> {
  const [
    { default: useSettingStore }, { default: useDailySettingsStore }, { default: useVaultIndexStore, waitForVaultIndexSettled }, { default: useCollectStore },
    { dailyNotePath, toDateKey }, { readNote }, { getEditorAISettings }, { askCollectModel }, { listAgentSettings },
  ] = await Promise.all([
    import('@/stores/setting'), import('@/stores/daily-settings'), import('@/stores/vault-index'), import('@/stores/collect'),
    import('@/lib/daily/format'), import('@/lib/daily/note-io'), import('@/lib/ai/utils'), import('@/lib/collect/ai'), import('@/db/agents'),
  ])
  // ALMNC-117：啟動後索引還在掃時，日誌的修改時間還是 0；這時記下的版本會在索引掃完後被當成過時，一整理完就標「有新內容」。
  await waitForVaultIndexSettled()
  const now = new Date()
  const workspace = useSettingStore.getState().workspacePath || ''
  await useDailySettingsStore.getState().initSettings()
  const { dailyFolder, dailyPattern } = useDailySettingsStore.getState()
  const date = toDateKey(now)
  const path = dailyNotePath(now, dailyFolder, dailyPattern)
  const record = readDigestCache(workspace, date)
  const collectPrefix = `${DIGEST_COLLECT_PREFIX}${date}:`

  const deps: DigestDeps = {
    date,
    path,
    readJournal: () => readNote(path),
    journalMtime: () => useVaultIndexStore.getState().notes.get(path)?.mtime ?? 0,
    hasModel: async () => Boolean(await getEditorAISettings()),
    ask: prompt => askCollectModel(prompt, undefined, { silent: true }),
    commander: async () => {
      const commander = (await listAgentSettings()).find(agent => agent.role === 'commander' && agent.enabled)
      return commander ? { id: commander.id, name: commander.name } : { name: '' }
    },
    sentKeys: () => {
      // 本機記下的＋收集裡今天已有的（含別台同步來、已接受或放棄還留著的）
      const keys = new Set(readDigestCache(workspace, date).sent)
      for (const item of useCollectStore.getState().items) {
        if (!item.id.startsWith(collectPrefix)) continue
        keys.add(item.id.slice(collectPrefix.length))
        for (const proposal of item.proposals) if (normalizeSentence(proposal.title)) keys.add(sentenceKey(proposal.title))
      }
      return keys
    },
    markSent: keys => {
      const current = readDigestCache(workspace, date)
      writeDigestCache({ ...current, sent: [...new Set([...current.sent, ...keys])] })
    },
    submitTask: async (id, proposal, commander) => {
      const collect = useCollectStore.getState()
      await collect.hydrate()
      await collect.addProposals(id, labels.origin(commander), [proposal])
    },
    save: entry => {
      const current = readDigestCache(workspace, date)
      writeDigestCache({ ...current, entry })
      onSave(entry)
    },
    now: () => Date.now(),
  }
  await useCollectStore.getState().hydrate().catch(() => undefined)
  return { deps, workspace, record }
}

const useJournalDigestStore = create<JournalDigestState>((set, get) => ({
  workspace: '',
  date: '',
  entry: null,
  running: false,

  load: (workspace, date) => {
    if (get().workspace === workspace && get().date === date && get().entry) return
    set({ workspace, date, entry: readDigestCache(workspace, date).entry })
  },

  refresh: options => {
    if (inflight) return inflight
    inflight = (async () => {
      set({ running: true })
      try {
        const { deps, workspace, record } = await defaultDeps(options.labels, entry => set({ workspace, date: entry.date, entry }))
        if (options.auto && record.entry?.kind === 'ok' && record.entry.path === deps.path && record.entry.journalMtime >= deps.journalMtime()) return
        await runJournalDigest(deps)
      } catch (error) {
        console.warn('[journal-digest] refresh failed', error)
      } finally {
        set({ running: false })
        inflight = null
      }
    })()
    return inflight
  },
}))

export default useJournalDigestStore
