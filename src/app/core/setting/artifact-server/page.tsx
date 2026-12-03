'use client'

// Fork（almanac ALMNC-121）：設定 › 擴充 › Artifact Server。只在新介面（V3）出現。
// 填本機已在執行的 Artifact Server 位址與 API 金鑰；Almanac 不啟動、不修改 Artifact Server。
// 位址與金鑰都交給 Tauri 端存進安全儲存（src-tauri/src/artifact_server.rs），金鑰不回到畫面。金鑰欄位存完就清空，畫面上不回填。
import { useEffect, useState } from 'react'
import { useTranslations } from 'next-intl'
import { Activity, FileStack, Globe, KeyRound, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { SettingSection, SettingType } from '../components/setting-base'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Item, ItemActions, ItemContent, ItemDescription, ItemGroup, ItemMedia, ItemTitle } from '@/components/ui/item'
import { useUiV3 } from '@/lib/fork-ui'
import {
  ArtifactServerError, DEFAULT_ARTIFACT_SERVER_URL, isValidArtifactServerKey, normalizeArtifactServerUrl,
} from '@/lib/artifact-server/client'
import useArtifactServerStore, { isArtifactServerConfigured, issueMessageKey } from '@/stores/artifact-server'

export default function ArtifactServerSettingPage() {
  const v3 = useUiV3()
  return v3 ? <ArtifactServerSettings /> : null
}

export function ArtifactServerSettings() {
  const t = useTranslations('settings.artifactServer')
  const loaded = useArtifactServerStore(state => state.loaded)
  const init = useArtifactServerStore(state => state.init)
  useEffect(() => { void init() }, [init])

  return (
    <SettingType id="artifactServer" title={t('title')} desc={t('desc')} icon={<FileStack className="size-4 lg:size-6" />}>
      {loaded ? (
        <>
          <ConnectionSection />
          <StatusSection />
        </>
      ) : null}
    </SettingType>
  )
}

function ConnectionSection() {
  const t = useTranslations('settings.artifactServer')
  const baseUrl = useArtifactServerStore(state => state.baseUrl)
  const hasKey = useArtifactServerStore(state => state.hasKey)
  const configError = useArtifactServerStore(state => state.configError)
  const save = useArtifactServerStore(state => state.save)
  const removeKey = useArtifactServerStore(state => state.removeKey)
  const [address, setAddress] = useState(baseUrl || DEFAULT_ARTIFACT_SERVER_URL)
  const [apiKey, setApiKey] = useState('')
  const [saving, setSaving] = useState(false)
  useEffect(() => setAddress(baseUrl || DEFAULT_ARTIFACT_SERVER_URL), [baseUrl])

  const addressValid = normalizeArtifactServerUrl(address) !== null
  const keyValid = apiKey.trim() === '' || isValidArtifactServerKey(apiKey.trim())
  const canSave = addressValid && keyValid && (apiKey.trim() !== '' || hasKey)

  async function submit() {
    if (!canSave || saving) return
    setSaving(true)
    try {
      await save({ baseUrl: address, apiKey })
      setApiKey('')
      toast.success(t('saved'))
    } catch (error) {
      const kind = error instanceof ArtifactServerError ? error.kind : 'storage'
      toast.error(t('saveFailed'), { description: t(`saveFailedReason.${kind === 'invalidUrl' || kind === 'invalidKey' ? kind : 'storage'}`) })
    } finally {
      setSaving(false)
    }
  }

  async function forgetKey() {
    try {
      await removeKey()
      toast.success(t('apiKey.removed'))
    } catch {
      toast.error(t('saveFailed'), { description: t('saveFailedReason.storage') })
    }
  }

  return (
    <SettingSection title={t('sections.connection')} desc={t('apiKey.howTo')}>
      <form
        className="contents"
        onSubmit={(event) => { event.preventDefault(); void submit() }}
      >
        <ItemGroup className="gap-3">
          <Item variant="outline">
            <ItemMedia variant="icon"><Globe /></ItemMedia>
            <ItemContent>
              <ItemTitle>{t('address.title')}</ItemTitle>
              <ItemDescription>{addressValid ? t('address.desc') : t('address.invalid')}</ItemDescription>
            </ItemContent>
            <ItemActions>
              <Input
                className="w-64"
                value={address}
                placeholder={DEFAULT_ARTIFACT_SERVER_URL}
                aria-label={t('address.title')}
                aria-invalid={!addressValid || undefined}
                onChange={event => setAddress(event.target.value)}
              />
            </ItemActions>
          </Item>
          <Item variant="outline">
            <ItemMedia variant="icon"><KeyRound /></ItemMedia>
            <ItemContent>
              <ItemTitle>{t('apiKey.title')}</ItemTitle>
              <ItemDescription>
                {!keyValid ? t('apiKey.invalid') : configError === 'storage' ? t('apiKey.storageError') : hasKey ? t('apiKey.saved') : t('apiKey.missing')}
              </ItemDescription>
            </ItemContent>
            <ItemActions>
              <Input
                className="w-64"
                type="password"
                autoComplete="off"
                spellCheck={false}
                value={apiKey}
                placeholder={hasKey ? t('apiKey.replacePlaceholder') : t('apiKey.placeholder')}
                aria-label={t('apiKey.title')}
                aria-invalid={!keyValid || undefined}
                onChange={event => setApiKey(event.target.value)}
              />
              {hasKey && (
                <Button type="button" variant="ghost" size="icon" aria-label={t('apiKey.remove')} title={t('apiKey.remove')} onClick={() => void forgetKey()}>
                  <Trash2 />
                </Button>
              )}
            </ItemActions>
          </Item>
          <div className="flex justify-end">
            <Button type="submit" disabled={!canSave || saving}>{t('save')}</Button>
          </div>
        </ItemGroup>
      </form>
    </SettingSection>
  )
}

function StatusSection() {
  const t = useTranslations('settings.artifactServer')
  const errors = useTranslations('artifactServer.errors')
  const baseUrl = useArtifactServerStore(state => state.baseUrl)
  const hasKey = useArtifactServerStore(state => state.hasKey)
  const queue = useArtifactServerStore(state => state.queue)
  const refresh = useArtifactServerStore(state => state.refresh)
  const configured = isArtifactServerConfigured({ baseUrl, hasKey })

  let text: string
  if (!configured) text = t('status.notConfigured')
  else if (queue.status === 'loading') text = t('status.checking')
  else if (queue.status === 'ready') text = t('status.ok', { count: queue.items.length })
  else if (queue.status === 'error' && queue.error) {
    const key = issueMessageKey(queue.error.kind)
    text = t('status.error', { title: errors(`${key}.title`), hint: errors(`${key}.hint`, { url: baseUrl, status: queue.error.status ?? '' }) })
  } else text = t('status.idle')

  return (
    <SettingSection title={t('sections.status')}>
      <Item variant="outline">
        <ItemMedia variant="icon"><Activity /></ItemMedia>
        <ItemContent>
          <ItemTitle>{t('status.title')}</ItemTitle>
          <ItemDescription role="status">{text}</ItemDescription>
        </ItemContent>
        <ItemActions>
          <Button type="button" variant="outline" disabled={!configured || queue.status === 'loading'} onClick={() => void refresh()}>
            {t('status.test')}
          </Button>
        </ItemActions>
      </Item>
    </SettingSection>
  )
}
