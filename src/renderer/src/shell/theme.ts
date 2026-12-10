import { useSyncExternalStore } from 'react'

export type ThemePref = 'light' | 'dark' | 'system'

export const THEME_KEY = 'devops-desktop:theme'
const THEME_EVENT = 'devops-desktop:theme-change'

export function readTheme(): ThemePref {
  try {
    const v = localStorage.getItem(THEME_KEY)
    return v === 'light' || v === 'dark' || v === 'system' ? v : 'system'
  } catch {
    return 'system'
  }
}

/** Marca o tema em <html data-theme="..."> (o index.css decide os tokens a partir dele). */
export function applyTheme(pref: ThemePref) {
  document.documentElement.setAttribute('data-theme', pref)
}

/** Chamado em main.tsx antes da primeira pintura. */
export function applyStoredTheme() {
  applyTheme(readTheme())
}

export function setTheme(pref: ThemePref) {
  try {
    localStorage.setItem(THEME_KEY, pref)
  } catch {
    /* sem armazenamento: vale só nesta sessão */
  }
  applyTheme(pref)
  window.dispatchEvent(new Event(THEME_EVENT))
}

function subscribe(cb: () => void) {
  window.addEventListener(THEME_EVENT, cb)
  window.addEventListener('storage', cb)
  return () => {
    window.removeEventListener(THEME_EVENT, cb)
    window.removeEventListener('storage', cb)
  }
}

export function useTheme(): [ThemePref, (p: ThemePref) => void] {
  const pref = useSyncExternalStore(subscribe, readTheme, () => 'system' as ThemePref)
  return [pref, setTheme]
}
