'use client'

// Fork（almanac ALMNC-121）：總覽上的「Artifact 審閱」區塊。
// 列出本機 Artifact Server 上有未解決留言串、或最近 7 天有新版本的 Artifact；點一列用獨立視窗開該 Artifact 的審閱頁。
// 放在總覽是因為總覽回答「現在該做什麼」，等人看的 Artifact 屬於這一類；工作台「審核」只放筆記庫內的等你清單，不混進外部服務。
// 還沒設定位址與 API 金鑰時整塊不畫（設定入口在 設定 › 擴充 › Artifact Server）。
// 連不上、金鑰錯、逾時只在這一塊顯示狀態與修正提示，不影響總覽其他區塊。
import { useEffect, useId } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import { ChevronRight, ExternalLink, RefreshCw } from 'lucide-react'
import { cn } from '@/lib/utils'
import { EmptyState } from '@/components/v3/empty-state'
import { SectionLabel } from '@/components/v3/section-label'
import type { ReviewQueueItem } from '@/lib/artifact-server/client'
import useArtifactServerStore, { isArtifactServerConfigured, issueMessageKey, reviewItemKey } from '@/stores/artifact-server'
import { useSettingsDialogStore } from '@/stores/settings-dialog'

// 與 today-v3-screen 的區塊同一組樣式。
const LINK = 'inline-flex shrink-0 cursor-pointer items-center gap-0.5 rounded-(--r-kbd) text-ui-compact font-normal text-muted-ink outline-none hover:text-ink focus-visible:ring-1 focus-visible:ring-ring/65 disabled:cursor-default disabled:opacity-50'
const BOX = 'rounded-(--r-md) border border-line bg-bg'

function relative(iso: string, locale: string): string {
  const minutes = Math.round((Date.now() - Date.parse(iso)) / 60_000)
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' })
  if (minutes < 60) return rtf.format(-Math.max(minutes, 0), 'minute')
  if (minutes < 60 * 24) return rtf.format(-Math.round(minutes / 60), 'hour')
  return rtf.format(-Math.round(minutes / 1440), 'day')
}

function openSettings() {
  useSettingsDialogStore.getState().openSettings('artifactServer')
}

function ReviewRow({ item }: { item: ReviewQueueItem }) {
  const t = useTranslations('artifactServer.review')
  const errors = useTranslations('artifactServer.errors')
  const locale = useLocale()
  const opening = useArtifactServerStore(state => state.opening)
  const openError = useArtifactServerStore(state => state.openError)
  const openReview = useArtifactServerStore(state => state.openReview)
  const key = reviewItemKey(item)
  const failed = openError?.key === key ? openError.kind : null
  const details = [
    item.openThreads > 0 ? t('openThreads', { count: item.openThreads }) : null,
    item.latestVersion ? t('newVersion', { number: item.latestVersion.number, when: relative(item.latestVersion.at, locale) }) : null,
  ].filter(Boolean).join(' · ')
  return (
    <li>
      <button
        type="button"
        disabled={opening !== null}
        aria-label={t('openLabel', { name: item.name })}
        onClick={() => void openReview(item, t('windowTitle', { name: item.name }))}
        className="flex min-h-11 w-full cursor-pointer items-center gap-2.5 px-3 py-2 text-left transition-colors duration-100 outline-none hover:bg-hover focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-ring/65 disabled:cursor-default disabled:opacity-60"
      >
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm text-ink">{item.name}</span>
          <span className={cn('block truncate text-xs tabular-nums', item.openThreads > 0 ? 'text-ink' : 'text-muted-ink')}>{details}</span>
        </span>
        <ExternalLink className={cn('size-3.5 shrink-0 text-muted-ink', opening === key && 'animate-pulse')} aria-hidden />
      </button>
      {failed && (
        <p role="alert" className="px-3 pb-2 text-xs text-danger">
          {t('openFailed', { reason: errors(`${issueMessageKey(failed)}.title`) })}
        </p>
      )}
    </li>
  )
}

export function ArtifactReviewSection() {
  const t = useTranslations('artifactServer')
  const id = useId()
  const loaded = useArtifactServerStore(state => state.loaded)
  const baseUrl = useArtifactServerStore(state => state.baseUrl)
  const hasKey = useArtifactServerStore(state => state.hasKey)
  const queue = useArtifactServerStore(state => state.queue)
  const init = useArtifactServerStore(state => state.init)
  const refresh = useArtifactServerStore(state => state.refresh)
  const configured = isArtifactServerConfigured({ baseUrl, hasKey })

  useEffect(() => { void init() }, [init])
  // 每次打開總覽（或改了設定）重新向 Artifact Server 要一次
  useEffect(() => { if (configured) void refresh() }, [configured, baseUrl, refresh])

  if (!loaded || !configured) return null

  const loading = queue.status === 'loading'
  const trailing = (
    <span className="flex items-center gap-3">
      {queue.status === 'ready' && queue.openThreads > 0 && (
        <span className="text-ui-compact font-normal text-muted-ink tabular-nums">{t('review.total', { count: queue.openThreads })}</span>
      )}
      <button type="button" onClick={() => void refresh()} disabled={loading} className={LINK} aria-label={t('review.refresh')}>
        <RefreshCw className={cn('size-3', loading && 'animate-spin')} aria-hidden />{t('review.refresh')}
      </button>
    </span>
  )

  let body
  if (queue.status === 'error' && queue.error) {
    const key = issueMessageKey(queue.error.kind)
    body = (
      <div role="status" className="flex flex-col gap-1 px-3 py-2.5">
        <p className="text-sm font-medium text-ink">{t(`errors.${key}.title`)}</p>
        <p className="text-xs text-muted-ink">{t(`errors.${key}.hint`, { url: baseUrl, status: queue.error.status ?? '' })}</p>
        <button type="button" onClick={openSettings} className={cn(LINK, 'mt-1 self-start text-ink')}>
          {t('openSettings')}<ChevronRight className="size-3" aria-hidden />
        </button>
      </div>
    )
  } else if (queue.status === 'ready' && queue.items.length === 0) {
    body = <EmptyState className="px-3 py-2.5" text={t('review.empty')} />
  } else if (queue.items.length > 0) {
    body = (
      <ul aria-label={t('review.label')} className="divide-y divide-line-soft">
        {queue.items.map(item => <ReviewRow key={reviewItemKey(item)} item={item} />)}
      </ul>
    )
  } else {
    body = <EmptyState className="px-3 py-2.5" text={t('review.loading')} />
  }

  return (
    <section aria-labelledby={id} className="flex flex-col gap-1.5">
      <SectionLabel className="px-1" trailing={trailing}>
        <h2 id={id}>{t('review.label')}</h2>
      </SectionLabel>
      <div className={BOX} aria-busy={loading}>{body}</div>
    </section>
  )
}
