'use client'

// Fork（almanac ALMNC-119.5）：主導覽「知識」頁——領域、各領域的 MOC 與知識筆記。
// 左欄是領域樹（最多兩層）＋「未歸屬」，右側是選中領域的 MOC 或未歸屬清單；頁首「新領域」和未歸屬清單的「新增領域」都是探索。
// 內容元件與資料全部重用整理頁的領域分頁（sidebar-v3/domains-tab.tsx），這裡只負責版面與選取。
// 選中的領域記在 useDomainPage（與整理頁共用，筆記的領域標籤也會開到同一個領域）；「未歸屬」只是這頁的檢視狀態。
import { useState } from 'react'
import { useTranslations } from 'next-intl'
import { Count } from '@/components/v3/count'
import { EmptyState } from '@/components/v3/empty-state'
import { useDomainPage } from '@/lib/sidebar-v3/domain-page'
import { useMainPageOverlay } from '@/lib/sidebar-v3/main-page-overlay'
import { cn } from '@/lib/utils'
import { PageHeader, PageSurface } from '../page-ui'
import { DomainDetail, DomainList, NewDomainButton, UnassignedList, useDomainsModel } from '../sidebar-v3/domains-tab'

const STATUS = 'px-4 py-4 text-ui-compact leading-5 text-muted-ink'

export function KnowledgePage() {
  const t = useTranslations('sidebarV3')
  const hide = useMainPageOverlay(state => state.hide)
  const domainId = useDomainPage(state => state.domainId)
  const open = useDomainPage(state => state.open)
  const [showUnassigned, setShowUnassigned] = useState(false)
  const { state, indexReady, tree, notePaths, unassigned, node, view, mocRef } = useDomainsModel(domainId)
  const title = t('nav.knowledge')

  const openDomain = (id: string | null) => {
    setShowUnassigned(false)
    open(id)
  }

  let content
  if (state === 'loading') content = <p role="status" className={STATUS}>{t('domains.loading')}</p>
  else if (state === 'error') content = <EmptyState className="px-4 py-4" text={t('domains.loadError')} />
  else if (showUnassigned) content = indexReady ? <UnassignedList notes={unassigned} /> : <p role="status" className={STATUS}>{t('domains.indexing')}</p>
  else if (domainId && !node) content = <EmptyState className="px-4 py-4" text={t('domains.missing')} action={<button type="button" className="cursor-pointer text-ui-compact text-ink underline underline-offset-2" onClick={() => openDomain(null)}>{t('domains.all')}</button>} />
  else if (node && view) content = <DomainDetail node={node} tree={tree} view={view} notePaths={notePaths} onOpen={openDomain} onBack={() => openDomain(null)} mocRef={mocRef} />
  else content = <EmptyState className="px-4 py-4" text={t('knowledgePage.pick')} />

  return (
    <PageSurface label={title} onDismiss={hide} className="bg-bg text-ink">
      <PageHeader title={title} subtitle={t('knowledgePage.subtitle')} onBack={hide} actions={<NewDomainButton />} />
      {/* data-left-sidebar：在這裡開筆記時沿用「從左側欄開檔就收起覆蓋層」的規則 */}
      <div className="flex min-h-0 flex-1 overflow-hidden" data-left-sidebar>
        <nav className="w-60 shrink-0 overflow-y-auto border-r border-line-soft" aria-label={t('knowledgePage.tree')}>
          {state === 'ready' && <DomainList tree={tree} onOpen={openDomain} selectedId={showUnassigned ? null : domainId} />}
          <div className="border-t border-line-soft p-2">
            <button
              type="button"
              className={cn('flex w-full min-w-0 cursor-pointer items-center gap-2 rounded-(--r) px-2 py-1.5 text-left text-ui-compact leading-5 text-ink outline-none hover:bg-hover focus-visible:ring-2 focus-visible:ring-ink', showUnassigned && 'bg-hover')}
              onClick={() => setShowUnassigned(true)}
              aria-current={showUnassigned || undefined}
            >
              <span className="min-w-0 flex-1 truncate font-medium">{t('domains.unassigned.title')}</span>
              {indexReady && <Count value={unassigned.length} showZero />}
            </button>
          </div>
        </nav>
        <div className="min-w-0 flex-1 overflow-y-auto">
          <div className="mx-auto max-w-ui-reading">{content}</div>
        </div>
      </div>
    </PageSurface>
  )
}
