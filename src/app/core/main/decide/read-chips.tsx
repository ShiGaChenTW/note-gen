'use client'

// Fork（almanac ALMNC-122.8）：提案詳情的「夥伴讀過的內容」：每項一個 chip 並顯示總數；點 chip 打開對應的資料源或筆記，
// 來源已刪除的 chip 不可點並註明。舊提案沒有紀錄（readItems 是 undefined）就不顯示這一區。
import { useEffect, useMemo, useState } from 'react'
import { useTranslations } from 'next-intl'
import { buildReadChips, type ReadChip, type ReadChipTarget, type ReadItem } from '@/lib/proposals/read-items'
import { cn } from '@/lib/utils'

type Found = Record<string, boolean | string>

/** 查每個資料源、筆記還在不在（資料源帶回目前的 id）。查不到（例如還在讀資料庫）就先當作在。 */
function useExistence(items: readonly ReadItem[] | undefined) {
  const [found, setFound] = useState<Found>({})
  const signature = useMemo(() => JSON.stringify(items ?? []), [items])
  useEffect(() => {
    const list: ReadItem[] = JSON.parse(signature)
    if (!list.length) return
    let alive = true
    void (async () => {
      const [{ getSource }, { noteExists }] = await Promise.all([import('@/db/v3-sources'), import('@/lib/daily/note-io')])
      const next: Found = {}
      await Promise.all(list.map(async item => {
        try {
          if (item.kind === 'source') {
            const source = await getSource(item.sourceId)
            next[`source:${item.sourceId}`] = source ? source.id : false
          } else if (item.kind !== 'search') {
            next[`note:${item.path}`] = await noteExists(item.path)
          }
        } catch (error) {
          console.debug('[workbench] read chip check skipped:', error)
        }
      }))
      if (alive) setFound(next)
    })()
    return () => { alive = false }
  }, [signature])
  return found
}

async function openTarget(target: ReadChipTarget) {
  if (target.type === 'source') {
    const { openWorkbench } = await import('@/lib/workbench/open')
    openWorkbench('sources', `src:${target.sourceId}`)
    return
  }
  const [{ revealInFileTree }, { default: useArticleStore }, { default: emitter }] = await Promise.all([
    import('@/lib/daily/note-io'),
    import('@/stores/article'),
    import('@/lib/emitter'),
  ])
  await revealInFileTree(target.path)
  // 打開是看，不是寫：檔案剛好不見時不生出空白檔。
  await useArticleStore.getState().setActiveFilePath(target.path, true, { createIfMissing: false })
  emitter.emit('show-editor')
}

function Chip({ chip }: { chip: ReadChip }) {
  const t = useTranslations('workbench.readItems')
  const body = (
    <>
      <span className="shrink-0 text-faint">{t(`kinds.${chip.kind}`)}</span>
      <span className={cn('truncate', chip.missing && 'line-through')}>{chip.label}</span>
      {chip.missing && <span className="shrink-0 text-faint">{t('missing')}</span>}
    </>
  )
  const base = 'inline-flex max-w-full items-center gap-1 rounded-(--r-kbd) bg-hover px-2 py-0.5 text-xs text-muted-ink'
  const target = chip.target
  if (!target) {
    return (
      <span role="listitem" data-testid="read-chip" data-kind={chip.kind} data-missing={chip.missing || undefined} title={chip.missing ? t('missingTitle') : chip.label} className={base}>
        {body}
      </span>
    )
  }
  return (
    <button
      type="button"
      role="listitem"
      data-testid="read-chip"
      data-kind={chip.kind}
      title={chip.label}
      onClick={() => void openTarget(target).catch(error => console.error('[workbench] open read chip failed:', error))}
      className={cn(base, 'cursor-pointer outline-none hover:bg-active hover:text-ink focus-visible:ring-1 focus-visible:ring-ink/60')}
    >
      {body}
    </button>
  )
}

export function ReadChips({ items, className }: { items: readonly ReadItem[] | undefined, className?: string }) {
  const t = useTranslations('workbench.readItems')
  const found = useExistence(items)
  if (!items) return null
  const { total, chips } = buildReadChips(items, {
    source: id => found[`source:${id}`],
    note: path => found[`note:${path}`] as boolean | undefined,
  })
  return (
    <section className={cn('mt-3 text-ui-compact', className)} data-testid="read-chips" aria-label={t('heading', { count: total })}>
      <p className="text-xs text-muted-ink" data-testid="read-chips-total">{total ? t('heading', { count: total }) : t('none')}</p>
      {total > 0 && (
        <div role="list" className="mt-1.5 flex flex-wrap gap-1.5">
          {chips.map(chip => <Chip key={chip.key} chip={chip} />)}
        </div>
      )}
    </section>
  )
}
