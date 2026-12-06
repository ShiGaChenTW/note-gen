// Fork（almanac ALMNC-111.3）：V3 的維護入口。背景任務清單（狀態列背景作業清單底部、指令面板）、
// 指令面板「重新掃描筆記庫索引」（掃描中 toast → 完成或失敗 toast）。
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderV3, screen, waitFor } from '@/test/render-v3'
import { useAnywhereStore } from '@/lib/anywhere/store'
import { useAgentTaskStore } from '@/lib/agent-tasks'
import useArticleStore from '@/stores/article'
import useVaultIndexStore from '@/stores/vault-index'

const toast = vi.hoisted(() => ({
  loading: vi.fn(() => 'rescan-toast'),
  success: vi.fn(),
  error: vi.fn(),
}))
vi.mock('sonner', () => ({ toast }))

vi.mock('@/db/canvases', async (importOriginal) => ({
  ...await importOriginal<typeof import('@/db/canvases')>(),
  getCanvasProjectSummaries: vi.fn(async () => []),
}))

// 待審提案固定為空（同一個陣列，免得面板每次 render 都拿到新的提案清單）
const noCards = vi.hoisted(() => [] as never[])
vi.mock('@/lib/workbench/use-workbench', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/workbench/use-workbench')>()
  return { ...actual, useWorkbenchCount: () => 0, useReviewData: () => ({ all: noCards, visible: noCards, aside: noCards, now: 0 }) }
})

vi.mock('@/db/agents', () => ({
  ensureDefaultRoster: vi.fn(async () => []),
  listAgentSettings: vi.fn(async () => []),
}))

vi.mock('@/stores/eink', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/stores/eink')>()
  actual.default.setState({ init: async () => {}, pins: [] })
  return actual
})

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn(), back: vi.fn(), forward: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/core/main',
  useSearchParams: () => new URLSearchParams(),
}))

const { AnywhereCommandPalette } = await import('./command-palette')
const { BackgroundOpsStatus } = await import('../background-ops-status')

async function runCommand(title: string) {
  act(() => useAnywhereStore.setState({ paletteOpen: true }))
  const view = renderV3(<AnywhereCommandPalette />)
  await view.user.type(await screen.findByRole('combobox'), title)
  await view.user.click(await screen.findByRole('option', { name: title }))
  return view
}

beforeEach(() => {
  vi.clearAllMocks()
  useAgentTaskStore.getState().closeSheet()
  useAnywhereStore.setState({ paletteOpen: false })
  useArticleStore.setState({ activeFilePath: '' })
  useVaultIndexStore.getState().reset('/vault')
})

afterEach(() => {
  useAgentTaskStore.getState().closeSheet()
  useAnywhereStore.setState({ paletteOpen: false })
  useVaultIndexStore.getState().reset('')
  useVaultIndexStore.getState().setRescan(null)
})

describe('背景任務清單的入口', () => {
  it('狀態列背景作業清單底部的「查看任務」打開背景任務清單並收起作業清單', async () => {
    const { user } = renderV3(<BackgroundOpsStatus />)
    await user.click(screen.getByRole('button', { name: '背景作業' }))
    const open = await screen.findByRole('button', { name: '開啟背景任務清單（可續跑沒做完的任務）' })
    expect(open).toHaveTextContent('查看任務')

    await user.click(open)

    expect(useAgentTaskStore.getState()).toMatchObject({ sheetOpen: true, reviewTaskId: null })
    await waitFor(() => expect(screen.queryByRole('dialog', { name: '背景作業' })).not.toBeInTheDocument())
  })

  it('指令面板「查看背景任務」打開背景任務清單', async () => {
    await runCommand('查看背景任務')

    expect(useAgentTaskStore.getState().sheetOpen).toBe(true)
    expect(useAnywhereStore.getState().paletteOpen).toBe(false)
  })
})

describe('指令面板「重新掃描筆記庫索引」', () => {
  it('掃描中顯示載入中 toast，完成後原地換成檔案數', async () => {
    let finish!: () => void
    const rescan = vi.fn(() => {
      useVaultIndexStore.getState().setStatus('scanning')
      return new Promise<void>(resolve => {
        finish = () => {
          useVaultIndexStore.getState().setLastScan({ ms: 5, files: 42, indexed: 42, fromCache: false })
          useVaultIndexStore.getState().setStatus('ready')
          resolve()
        }
      })
    })
    useVaultIndexStore.getState().setRescan(rescan)

    await runCommand('重新掃描筆記庫索引')

    await waitFor(() => expect(rescan).toHaveBeenCalledOnce())
    expect(toast.loading).toHaveBeenCalledWith('正在掃描筆記庫索引…')
    expect(toast.success).not.toHaveBeenCalled()

    await act(async () => finish())

    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('已重新掃描筆記庫索引，共 42 個檔案', { id: 'rescan-toast' }))
    expect(toast.error).not.toHaveBeenCalled()
  })

  it('掃描失敗時同一則 toast 換成錯誤訊息', async () => {
    useVaultIndexStore.getState().setRescan(vi.fn(async () => {
      useVaultIndexStore.getState().setStatus('error', 'disk unavailable')
    }))

    await runCommand('重新掃描筆記庫索引')

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('無法掃描筆記庫索引，請再試一次', {
      id: 'rescan-toast',
      description: 'disk unavailable',
    }))
    expect(toast.success).not.toHaveBeenCalled()
  })

  it('索引服務還沒啟動時直接提示，不顯示掃描中', async () => {
    useVaultIndexStore.getState().setRescan(null)

    await runCommand('重新掃描筆記庫索引')

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('筆記庫索引還沒啟動，請先開啟筆記庫再試一次'))
    expect(toast.loading).not.toHaveBeenCalled()
  })
})
