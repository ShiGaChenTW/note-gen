// Fork（almanac ALMNC-111.8）：「可以交給 Agent」訊號規則只在 Classic 首頁執行；V3 首頁是「今天」畫面，不跑 evaluateSignals。
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderV3 } from '@/test/render-v3'
import useHomeStore from '@/stores/home'
import useVaultIndexStore from '@/stores/vault-index'

const spies = vi.hoisted(() => ({ evaluateSignals: vi.fn() }))
vi.mock('@/lib/home/signals', async importOriginal => {
  const actual = await importOriginal<typeof import('@/lib/home/signals')>()
  spies.evaluateSignals.mockImplementation(actual.evaluateSignals)
  return { ...actual, evaluateSignals: spies.evaluateSignals }
})
vi.mock('../today/today-page', () => ({
  TodayProvider: ({ children }: { children: React.ReactNode }) => children,
  useTodayTitle: () => ({ title: '', subtitle: '' }),
}))
vi.mock('../today-v3/today-v3-screen', () => ({ TodayV3Screen: () => <div data-testid="today-v3" /> }))
// 只留訊號卡，其他卡片與它們的資料來源和這裡無關。
vi.mock('./home-cards', async () => {
  const { useSignalNeeds } = await import('./cards/signals-card')
  return { HOME_CARDS: [{ key: 'signals', defaultOn: true, slots: {}, useNeeds: useSignalNeeds }] }
})

const { HomeScreen } = await import('./home-screen')
const initialHome = useHomeStore.getState()
const initialVault = useVaultIndexStore.getState()

beforeEach(() => {
  spies.evaluateSignals.mockClear()
  useHomeStore.setState({ loaded: true, visible: true, prefs: { order: ['signals'], hidden: [], shown: [] } })
  useVaultIndexStore.setState({ status: 'ready' })
})

afterEach(() => {
  useHomeStore.setState(initialHome)
  useVaultIndexStore.setState(initialVault)
})

describe('訊號規則（ALMNC-111.8）', () => {
  it('V3 首頁不執行 evaluateSignals', () => {
    const view = renderV3(<HomeScreen />, { mode: 'v3' })
    expect(view.getByTestId('today-v3')).toBeInTheDocument()
    expect(spies.evaluateSignals).not.toHaveBeenCalled()
  })

  it('Classic 首頁仍會執行（對照組，證明上面的斷言有效）', () => {
    renderV3(<HomeScreen />, { mode: 'classic' })
    expect(spies.evaluateSignals).toHaveBeenCalled()
  })
})
