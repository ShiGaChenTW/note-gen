import { useTranslations } from 'next-intl'
import { EmptyState } from '@/components/v3/empty-state'
import { useMainPageOverlay } from '@/lib/sidebar-v3/main-page-overlay'
import type { MainPage } from '@/lib/sidebar-v3/nav'
import { PageHeader, PageSurface } from '../page-ui'

export function UpcomingPage({ page }: { page: MainPage }) {
  const t = useTranslations('sidebarV3')
  const hide = useMainPageOverlay(state => state.hide)
  const title = t(`nav.${page}`)

  return (
    <PageSurface label={title} onDismiss={hide} className="bg-bg text-ink">
      <PageHeader title={title} onBack={hide} />
      <EmptyState className="px-5 py-4" text={t('comingSoon')} />
    </PageSurface>
  )
}
