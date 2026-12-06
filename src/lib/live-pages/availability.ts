import { checkIsTauri, isMobileDevice } from '@/lib/check'

export function useLivePagesSupported() {
  return checkIsTauri() && !isMobileDevice()
}
