// Fork（almanac ALMNC-121）：審閱視窗的 label。每個 Artifact 一個視窗；Tauri 的 label 只收英數字與 - / : _。
export function reviewWindowLabel(projectId: string, artifactId: string): string {
  const safe = (value: string) => value.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 80)
  return `artifact-review-${safe(projectId)}-${safe(artifactId)}`
}
