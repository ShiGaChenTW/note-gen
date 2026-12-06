// Fork（almanac ALMNC-111.8）：V3 不掛知識報告排程（ReportService），Classic 照舊；足跡記錄（ActivityTracker）兩邊都要掛。
import { afterEach, describe, expect, it, vi } from 'vitest'
import { renderV3, screen } from '@/test/render-v3'
import useHomeStore from '@/stores/home'

vi.mock('next/navigation', () => ({ useSearchParams: () => null }))
// HomeService 其他很重、和這裡無關的葉子元件換成空元件。
vi.mock('../research-map/research-map-service', () => ({ ResearchMapScreen: () => null }))
vi.mock('../sidebar-v3/main-page-screen', () => ({ MainPageScreen: () => null }))
vi.mock('../week/slot-service', () => ({ SlotService: () => null }))
vi.mock('../review/review-service', () => ({ ReviewService: () => null }))
vi.mock('../week/week-screen', () => ({ WeekScreen: () => null }))
vi.mock('../collect/collect-screen', () => ({ CollectScreen: () => null }))
vi.mock('../decide/decide-screen', () => ({ DecideScreen: () => null }))
vi.mock('../inbox/inbox-screen', () => ({ InboxScreen: () => null }))
vi.mock('../prompt-library/prompt-library-screen', () => ({ PromptLibraryScreen: () => null }))
vi.mock('../threads/threads-screen', () => ({ ThreadsScreen: () => null }))
vi.mock('./home-cards', () => ({ HOME_CARDS: [] }))
vi.mock('./home-screen', () => ({ HomeScreen: () => null }))
vi.mock('./cards/footprint-card', () => ({ ActivityTracker: () => <div data-testid="activity-tracker" /> }))
vi.mock('./cards/report-card', () => ({ ReportService: () => <div data-testid="report-service" /> }))
vi.mock('./cards/report-drawer', () => ({ ReportDrawer: () => null }))

const { HomeService } = await import('./home-service')
const initialHome = useHomeStore.getState()

afterEach(() => {
  useHomeStore.setState(initialHome)
})

describe('HomeService 背景工作（ALMNC-111.8）', () => {
  it('V3 不掛 ReportService（不註冊報告排程），ActivityTracker 照常掛', () => {
    useHomeStore.setState({ init: async () => {} })
    renderV3(<HomeService />, { mode: 'v3' })
    expect(screen.queryByTestId('report-service')).toBeNull()
    expect(screen.getByTestId('activity-tracker')).toBeInTheDocument()
  })

  it('Classic 仍掛 ReportService', () => {
    useHomeStore.setState({ init: async () => {} })
    renderV3(<HomeService />, { mode: 'classic' })
    expect(screen.getByTestId('report-service')).toBeInTheDocument()
    expect(screen.getByTestId('activity-tracker')).toBeInTheDocument()
  })
})
