'use client'

// Fork（almanac ALMNC-114）：設定「你的名字」。總覽招呼語接這個名字（早安，Scott）；留空只打招呼。
// 離開欄位或按 Enter 才寫入 store.json 的 userName（不是每打一個字就寫）；名字不變就不寫。只在 V3（總覽只有 V3）。
import { useEffect, useState } from 'react'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'
import { Input } from '@/components/ui/input'
import { useUiV3 } from '@/lib/fork-ui'
import { normalizeUserName, USER_NAME_MAX_LENGTH, useUserNameStore } from '@/lib/overview/user-name'

export function UserNameSettings() {
  const v3 = useUiV3()
  const t = useTranslations('userNameSetting')
  const { name, ready, load, setName } = useUserNameStore()
  const [draft, setDraft] = useState(name)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (v3) void load()
  }, [v3, load])
  useEffect(() => { setDraft(name) }, [name])

  if (!v3) return null

  async function commit() {
    const next = normalizeUserName(draft)
    if (next === name) {
      setDraft(next)
      return
    }
    setBusy(true)
    try {
      const saved = await setName(next)
      setDraft(saved)
      toast.success(saved ? t('saved') : t('cleared'))
    } catch {
      setDraft(name)
      toast.error(t('error'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-col gap-3 rounded-md border p-4 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
      <div className="min-w-0">
        <label htmlFor="user-name" className="text-sm font-medium">{t('title')}</label>
        <p id="user-name-desc" className="mt-1 text-sm text-muted-foreground">{t('description')}</p>
      </div>
      <Input
        id="user-name"
        aria-describedby="user-name-desc"
        className="sm:w-56"
        value={draft}
        maxLength={USER_NAME_MAX_LENGTH}
        placeholder={t('placeholder')}
        disabled={!ready || busy}
        autoComplete="off"
        onChange={event => setDraft(event.target.value)}
        onBlur={() => void commit()}
        onKeyDown={event => {
          if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
            event.preventDefault()
            event.currentTarget.blur()
          }
        }}
      />
    </div>
  )
}
