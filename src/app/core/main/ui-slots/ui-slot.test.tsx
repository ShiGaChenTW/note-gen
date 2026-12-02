// Fork（almanac ALMNC-110.1）：可自訂區塊——旗標、讀檔與預設、錯誤只停在該區塊、回到預設。
import { lstat, mkdir, mkdtemp, readdir, readFile, rename, rm, unlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderV3, screen, within } from '@/test/render-v3'
import { encodeLivePage } from '@/lib/live-pages/program'
import { createUiSlotFiles } from '@/lib/ui-slots/files'
import { useUiSlotStore } from '@/stores/ui-slots'
import useSettingStore from '@/stores/setting'
import { UiSlot } from './ui-slot'

const env = vi.hoisted(() => ({ root: '', tauri: true, openFile: vi.fn(), openUrl: vi.fn() }))

vi.mock('@/lib/check', () => ({ checkIsTauri: () => env.tauri, isMobileDevice: () => false }))
vi.mock('@/lib/workspace', () => ({ getWorkspaceAbsolutePath: async () => env.root }))
vi.mock('@/stores/article', () => ({ default: { getState: () => ({ setActiveFilePath: env.openFile }) } }))
vi.mock('@tauri-apps/plugin-opener', () => ({ openUrl: env.openUrl }))
vi.mock('@tauri-apps/plugin-fs', () => ({
  exists: async (path: string) => lstat(path).then(() => true, () => false),
  lstat: async (path: string) => {
    const stat = await lstat(path)
    return { isDirectory: stat.isDirectory(), isFile: stat.isFile(), isSymlink: stat.isSymbolicLink(), size: stat.size }
  },
  readTextFile: (path: string) => readFile(path, 'utf8'),
  rename: (from: string, to: string) => rename(from, to),
  mkdir: (path: string) => mkdir(path),
  readDir: async (path: string) => (await readdir(path, { withFileTypes: true })).map(entry => ({
    name: entry.name, isFile: entry.isFile(), isDirectory: entry.isDirectory(), isSymlink: entry.isSymbolicLink(),
  })),
  writeTextFile: (path: string, content: string, options?: { createNew?: boolean }) => writeFile(path, content, { flag: options?.createNew ? 'wx' : 'w' }),
  remove: (path: string) => unlink(path),
}))
// 只包一層：source 含 Boom 時在畫面階段丟錯，用來驗證 error boundary；其他照原本的 LivePagePreview。
vi.mock('@/lib/live-pages/preview', async importOriginal => {
  const actual = await importOriginal<typeof import('@/lib/live-pages/preview')>()
  return {
    LivePagePreview: (props: Parameters<typeof actual.LivePagePreview>[0]) => {
      if (props.source.includes('Boom')) throw new Error('boom')
      return <actual.LivePagePreview {...props} />
    },
  }
})

const OVERVIEW = '總覽自訂區塊'
const DOMAIN = '領域總覽自訂區塊'
const slotFile = (id: string) => join(env.root, '.notegen/slots', `${id}.openui`)
async function writeSlot(id: string, content: string) {
  await mkdir(join(env.root, '.notegen/slots'), { recursive: true })
  await writeFile(slotFile(id), content)
}

function Screen() {
  return (
    <main>
      <p>原生內容</p>
      <UiSlot id="overview-below-status" />
      <UiSlot id="domain-overview" underline />
    </main>
  )
}

beforeEach(async () => {
  env.root = await mkdtemp(join(tmpdir(), 'ui-slot-view-'))
  env.tauri = true
  vi.clearAllMocks()
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})
  useSettingStore.setState({ almanacUiSlotsV1: true, workspacePath: env.root })
})
afterEach(async () => {
  vi.restoreAllMocks()
  await rm(env.root, { recursive: true, force: true })
})

describe('UiSlot', () => {
  it('旗標預設關閉；關閉或不是桌面版時不出現插槽，原生內容照舊', async () => {
    expect(useSettingStore.getInitialState().almanacUiSlotsV1).toBe(false)
    useSettingStore.setState({ almanacUiSlotsV1: false })
    const { unmount } = renderV3(<Screen />)
    expect(screen.getByText('原生內容')).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: OVERVIEW })).not.toBeInTheDocument()
    expect(screen.getByRole('main')).toHaveTextContent(/^原生內容$/)
    expect(screen.queryByRole('heading')).not.toBeInTheDocument()
    unmount()

    useSettingStore.setState({ almanacUiSlotsV1: true })
    env.tauri = false
    renderV3(<Screen />)
    expect(screen.queryByRole('region', { name: DOMAIN })).not.toBeInTheDocument()
  })

  it('開啟後沒有檔案顯示登記表的預設內容；有檔案就顯示檔案內容', async () => {
    await writeSlot('domain-overview', encodeLivePage('root = Page([Paragraph("Scott 的領域筆記"), NumberCard("篇數", 3)])'))
    renderV3(<Screen />)
    const overview = await screen.findByRole('region', { name: OVERVIEW })
    expect(await within(overview).findByText(/之後對夥伴說一句話/)).toBeInTheDocument()
    expect(within(overview).getByRole('heading', { name: '自訂區塊' })).toBeInTheDocument()
    const domain = screen.getByRole('region', { name: DOMAIN })
    expect(await within(domain).findByText('Scott 的領域筆記')).toBeInTheDocument()
    expect(within(domain).getByText('3')).toBeInTheDocument()
  })

  it('旗標在畫面開著時打開，插槽隨即出現', async () => {
    useSettingStore.setState({ almanacUiSlotsV1: false })
    renderV3(<Screen />)
    expect(screen.queryByRole('region', { name: OVERVIEW })).not.toBeInTheDocument()
    act(() => useSettingStore.setState({ almanacUiSlotsV1: true }))
    expect(await screen.findByRole('region', { name: OVERVIEW })).toBeInTheDocument()
  })

  it.each([
    ['檔案格式讀不懂', 'root = Page(['],
    ['元件未定義', encodeLivePage('root = Page([Unknown("x")])')],
    ['解析失敗', encodeLivePage('root = Page([Paragraph("x")')],
    ['禁止的 Mutation', encodeLivePage('w = Mutation("folderNoteCount", {folder: ""})\nroot = Page([Paragraph("x")])')],
  ])('%s：只有該區塊顯示錯誤與「回到預設」，其他區塊與原生內容不受影響', async (_case, content) => {
    await writeSlot('overview-below-status', content)
    renderV3(<Screen />)
    const overview = await screen.findByRole('region', { name: OVERVIEW })
    const alert = await within(overview).findByRole('alert')
    expect(alert).toHaveTextContent('這個區塊無法顯示')
    expect(within(alert).getByRole('button', { name: '回到預設' })).toBeEnabled()
    const domain = screen.getByRole('region', { name: DOMAIN })
    expect(await within(domain).findByText(/每個領域頁/)).toBeInTheDocument()
    expect(within(domain).queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.getByText('原生內容')).toBeInTheDocument()
  })

  it('畫的時候丟錯由 error boundary 擋在區塊內；回到預設把檔案改名成 .bak 並顯示預設內容', async () => {
    await writeSlot('overview-below-status', encodeLivePage('root = Page([Paragraph("Boom")])'))
    const { user } = renderV3(<Screen />)
    const overview = await screen.findByRole('region', { name: OVERVIEW })
    const alert = await within(overview).findByRole('alert')
    expect(alert).toHaveTextContent('boom')
    expect(screen.getByText('原生內容')).toBeInTheDocument()
    expect(await within(screen.getByRole('region', { name: DOMAIN })).findByText(/每個領域頁/)).toBeInTheDocument()

    await user.click(within(alert).getByRole('button', { name: '回到預設' }))
    expect(await within(overview).findByText(/之後對夥伴說一句話/)).toBeInTheDocument()
    expect(within(overview).queryByRole('alert')).not.toBeInTheDocument()
    expect(await readFile(`${slotFile('overview-below-status')}.bak`, 'utf8')).toContain('Boom')
    await expect(lstat(slotFile('overview-below-status'))).rejects.toThrow()
  })

  it('點連結：筆記交給編輯器開啟，https 交給系統瀏覽器', async () => {
    await writeSlot('overview-below-status', encodeLivePage('root = Page([LinkList("常用", [Link("今天", "Daily/Today.md"), Link("說明", "https://example.com")])])'))
    const { user } = renderV3(<Screen />)
    const overview = await screen.findByRole('region', { name: OVERVIEW })
    await user.click(await within(overview).findByRole('link', { name: '今天' }))
    await user.click(within(overview).getByRole('link', { name: '說明' }))
    expect(env.openFile).toHaveBeenCalledWith('Daily/Today.md')
    await vi.waitFor(() => expect(env.openUrl).toHaveBeenCalledWith('https://example.com'))
  })

  // ALMNC-110.2：夥伴套用過的修改可以在區塊上復原上一版、回到預設；套用後（revisions 加一）區塊重新讀檔。
  it('套用後區塊更新；「復原上一版」依序取回舊版，「回到預設」可再復原；沒有可復原時不顯示按鈕', async () => {
    const { user } = renderV3(<Screen />)
    const overview = await screen.findByRole('region', { name: OVERVIEW })
    expect(await within(overview).findByText(/之後對夥伴說一句話/)).toBeInTheDocument()
    expect(within(overview).queryByRole('button', { name: '復原上一版' })).not.toBeInTheDocument()
    expect(within(overview).queryByRole('button', { name: '回到預設' })).not.toBeInTheDocument()

    const files = createUiSlotFiles(env.root)
    await files.write('overview-below-status', 'root = Page([Paragraph("第一版")])')
    await files.write('overview-below-status', 'root = Page([Paragraph("第二版")])')
    act(() => useUiSlotStore.getState().bump('overview-below-status'))
    expect(await within(overview).findByText('第二版')).toBeInTheDocument()

    await user.click(within(overview).getByRole('button', { name: '復原上一版' }))
    expect(await within(overview).findByText('第一版')).toBeInTheDocument()

    await user.click(within(overview).getByRole('button', { name: '回到預設' }))
    expect(await within(overview).findByText(/之後對夥伴說一句話/)).toBeInTheDocument()
    await expect(lstat(slotFile('overview-below-status'))).rejects.toThrow()

    // 回到預設也能復原
    await user.click(within(overview).getByRole('button', { name: '復原上一版' }))
    expect(await within(overview).findByText('第一版')).toBeInTheDocument()
    await user.click(within(overview).getByRole('button', { name: '復原上一版' }))
    expect(await within(overview).findByText(/之後對夥伴說一句話/)).toBeInTheDocument()
    expect(within(overview).queryByRole('button', { name: '復原上一版' })).not.toBeInTheDocument()
    expect(within(overview).queryByRole('button', { name: '回到預設' })).not.toBeInTheDocument()
    // 另一個插槽不受影響
    expect(within(screen.getByRole('region', { name: DOMAIN })).queryByRole('button', { name: '復原上一版' })).not.toBeInTheDocument()
  })
})
