import { LEGACY_V3_PATHS, resolveStoredV3Page } from '@/lib/sidebar-v3/routes'
import { LegacyV3Redirect } from './redirect'

export const dynamicParams = false

export function generateStaticParams() {
  return LEGACY_V3_PATHS.map(legacyV3Page => ({ legacyV3Page }))
}

export default async function LegacyV3Page({ params }: {
  params: Promise<{ legacyV3Page: string }>
}) {
  const { legacyV3Page } = await params
  return <LegacyV3Redirect page={resolveStoredV3Page(`/core/${legacyV3Page}`)} />
}
