// Fork（almanac ALMNC-122.6）：清單裡每個指令實際做的事。鍵盤、原生選單、⌘K 面板都呼叫這裡。
import emitter from '@/lib/emitter'
import { useAnywhereStore } from '@/lib/anywhere/store'
import { useNoteListStore } from '@/lib/note-list/note-list'
import { openV3Page } from '@/lib/sidebar-v3/open-page'
import { openAddSource, openNewDocument } from '@/lib/workbench/open'
import { useSettingsDialogStore } from '@/stores/settings-dialog'
import { useSidebarStore } from '@/stores/sidebar'
import type { AppCommandId } from './app-commands'
import { useShortcutsOverview } from './overview-store'

const PAGES: Partial<Record<AppCommandId, string>> = {
  goOverview: 'overview',
  goWorkbench: 'workbench',
  goCalendar: 'calendar',
  goJournal: 'journal',
  goTodos: 'todos',
  goKnowledge: 'knowledge',
}

export async function runAppCommand(id: AppCommandId): Promise<void> {
  const page = PAGES[id]
  if (page) {
    openV3Page(page)
    return
  }
  switch (id) {
    case 'goAllNotes': useNoteListStore.getState().show(''); break
    case 'toggleWorkspace': emitter.emit('toggle-workspace'); break
    case 'toggleLeftSidebar': await useSidebarStore.getState().toggleLeftSidebar(); break
    case 'openPalette':
    case 'openPaletteAnywhere': useAnywhereStore.getState().togglePalette(); break
    case 'openChat': useAnywhereStore.getState().toggleChat(); break
    case 'openShortcuts': useShortcutsOverview.getState().toggle(); break
    case 'openSettings': useSettingsDialogStore.getState().openSettings(); break
    case 'newNote': await openNewDocument(); break
    case 'addSource': openAddSource(); break
  }
}
