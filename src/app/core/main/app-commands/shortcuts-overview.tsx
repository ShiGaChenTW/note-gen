'use client'

// Fork（almanac ALMNC-122.6）：⌘/ 快捷鍵一覽。內容全由指令清單與可自訂的鍵位設定產生，依範圍分組。
import { useMemo } from 'react'
import { useTranslations } from 'next-intl'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { ShortcutKbd } from '@/components/fork/shortcut-kbd'
import { editorShortcutDefinitions } from '@/config/editor-shortcuts'
import {
  APP_COMMANDS, LISTED_SHORTCUTS, SHORTCUT_GROUPS, WORKBENCH_KEYS, formatKeys, fromEditorShortcut, fromGlobalShortcut,
  type ShortcutGroup,
} from '@/lib/commands/app-commands'
import { useShortcutsOverview } from '@/lib/commands/overview-store'
import useEditorShortcutStore from '@/stores/editor-shortcut'
import useShortcutStore, { DEFAULT_GLOBAL_SHORTCUTS } from '@/stores/shortcut'
import { useSettingsDialogStore } from '@/stores/settings-dialog'

interface Row { id: string, label: string, keys: string | null, plain?: boolean }

export function ShortcutsOverview() {
  const t = useTranslations('appCommands')
  const tPalette = useTranslations('anywhere.commands')
  const tEditor = useTranslations('settings.shortcuts.editorShortcuts')
  const open = useShortcutsOverview(state => state.open)
  const setOpen = useShortcutsOverview(state => state.setOpen)
  const editorShortcuts = useEditorShortcutStore(state => state.shortcuts)
  const storedGlobal = useShortcutStore(state => state.shortcuts)

  const groups = useMemo(() => {
    const value = (keys: string) => (keys ? formatKeys(keys) : null)
    const rows: Record<ShortcutGroup, Row[]> = { global: [], navigate: [], command: [], bookSpine: [], workbench: [], editor: [] }
    const global = storedGlobal.length ? storedGlobal : DEFAULT_GLOBAL_SHORTCUTS
    for (const shortcut of global) {
      rows.global.push({ id: shortcut.key, label: t(`global.${shortcut.key}`), keys: shortcut.value ? value(fromGlobalShortcut(shortcut.value)) : null })
    }
    for (const command of APP_COMMANDS) {
      rows[command.group].push({ id: command.id, label: t(`titles.${command.id}`).replace(/…$/, ''), keys: value(command.keys) })
    }
    for (const shortcut of LISTED_SHORTCUTS) {
      rows[shortcut.group].push({ id: shortcut.id, label: t(`listed.${shortcut.id}`), keys: value(shortcut.keys) })
    }
    const editorValue = (id: string) => editorShortcuts.find(item => item.id === id)?.value ?? ''
    for (const definition of editorShortcutDefinitions) {
      if (definition.group === 'panes') {
        rows.bookSpine.push({ id: definition.id, label: tPalette(`${definition.id}.title`), keys: value(fromEditorShortcut(editorValue(definition.id))) })
      } else {
        rows.editor.push({ id: definition.id, label: tEditor(`commands.${definition.id}.title`), keys: value(fromEditorShortcut(editorValue(definition.id))) })
      }
    }
    for (const item of WORKBENCH_KEYS) {
      rows.workbench.push({ id: item.id, label: t(`workbench.${item.id}`), keys: item.keys, plain: true })
    }
    return SHORTCUT_GROUPS.map(group => ({ group, rows: rows[group] }))
  }, [editorShortcuts, storedGlobal, t, tPalette, tEditor])

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="sm:max-w-3xl" data-testid="shortcuts-overview">
        <DialogHeader>
          <DialogTitle>{t('overview.title')}</DialogTitle>
          <DialogDescription>
            {t('overview.description')}{' '}
            <button
              type="button"
              className="underline underline-offset-2 hover:text-ink"
              onClick={() => {
                setOpen(false)
                useSettingsDialogStore.getState().openSettings('shortcuts')
              }}
            >
              {t('overview.openSettings')}
            </button>
          </DialogDescription>
        </DialogHeader>
        <div className="-mx-1 max-h-[65vh] columns-1 gap-8 overflow-y-auto px-1 sm:columns-2">
          {groups.map(({ group, rows }) => (
            <section key={group} aria-label={t(`groups.${group}`)} className="mb-5 break-inside-avoid">
              <h3 className="mb-1.5 text-xs font-medium text-muted-ink">{t(`groups.${group}`)}</h3>
              <dl className="flex flex-col">
                {rows.map(row => (
                  <div key={`${group}:${row.id}`} className="flex min-h-7 items-center justify-between gap-3 border-b border-line/60 py-1 last:border-b-0">
                    <dt className="min-w-0 truncate text-ink">{row.label}</dt>
                    <dd className="shrink-0">
                      {row.keys
                        ? (row.plain ? <span className="font-mono text-xs text-muted-ink">{row.keys}</span> : <ShortcutKbd shortcut={row.keys} />)
                        : <span className="text-xs text-faint">{t('overview.unbound')}</span>}
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  )
}
