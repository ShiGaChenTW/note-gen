'use client'

// Fork（almanac ALMNC-110.3）：對話裡「區塊修改預覽」的領域頁版面。預覽不在領域頁裡，拿不到領域資料，
// 所以原生區塊畫成標了名稱的佔位框（套用後才顯示各領域自己的內容），加入的卡片照實畫出來；排列與顯示哪些跟套用後一樣。
import type { ReactNode } from 'react'
import { useTranslations } from 'next-intl'
import { SectionLabel } from '@/components/v3/section-label'
import { LivePagePreview, type LivePagePreviewProps } from '@/lib/live-pages/preview'
import { DomainPageHostContext, domainPageLibrary, type DomainBlockKey, type DomainPageHost } from '@/lib/ui-slots/domain-page-library'
import { validateDomainPage } from '@/lib/ui-slots/domain-page-program'

function Placeholder({ name, children }: { name: string, children?: ReactNode }) {
  const t = useTranslations('uiSlots.domainPage')
  return (
    <section aria-label={name} className="flex flex-col gap-1 rounded-(--r-md) border border-dashed border-line p-2">
      <SectionLabel as="h3">{name}</SectionLabel>
      <p className="text-ui-compact leading-5 text-muted-ink">{t('preview.native')}</p>
      {children}
    </section>
  )
}

function Block({ blockKey }: { blockKey: DomainBlockKey }) {
  const t = useTranslations('uiSlots.domainPage')
  return <Placeholder name={t(`blocks.${blockKey}`)} />
}

function Header({ links }: { links: ReactNode }) {
  const t = useTranslations('uiSlots.domainPage')
  return (
    <div className="flex flex-col gap-2">
      <p className="text-ui-compact leading-5 text-muted-ink">{t('preview.header')}</p>
      {links}
    </div>
  )
}

const host: DomainPageHost = {
  header: links => <Header links={links} />,
  block: key => <Block blockKey={key} />,
}

export function DomainPagePreview(props: Pick<LivePagePreviewProps, 'source' | 'tools'>) {
  return (
    <DomainPageHostContext.Provider value={host}>
      <LivePagePreview {...props} library={domainPageLibrary} validate={validateDomainPage} />
    </DomainPageHostContext.Provider>
  )
}
