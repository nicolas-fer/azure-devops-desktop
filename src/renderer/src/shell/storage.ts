export const LAST_KEY = 'devops-desktop:last'
export const COLLAPSED_KEY = 'devops-desktop:collapsed'

/** Última organização/projeto abertos (gravado pelo ProjectShell). */
export function readLast(): { org?: string; project?: string } {
  try {
    return JSON.parse(localStorage.getItem(LAST_KEY) ?? '{}')
  } catch {
    return {}
  }
}
