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

const systemDark = window.matchMedia('(prefers-color-scheme: dark)')

/** Tema em uso agora, já resolvido quando a preferência é "system". */
export function isDarkTheme(): boolean {
  const pref = readTheme()
  return pref === 'dark' || (pref === 'system' && systemDark.matches)
}

/** Avisa quando o tema em uso pode ter mudado: pela preferência do app ou pelo sistema. */
export function onThemeChange(cb: () => void): () => void {
  const unsubscribe = subscribe(cb)
  systemDark.addEventListener('change', cb)
  return () => {
    unsubscribe()
    systemDark.removeEventListener('change', cb)
  }
}

/** Pinta os botões da janela com a cor da faixa de abas do tema (--tabstrip-background em index.css). */
function syncTitleBar() {
  const color = getComputedStyle(document.documentElement).getPropertyValue('--tabstrip-background').trim()
  if (color) void window.appWindow.setTitleBar({ color, symbolColor: isDarkTheme() ? '#ffffff' : '#000000' })
}

/** Chamado em main.tsx antes da primeira pintura. */
export function applyStoredTheme() {
  applyTheme(readTheme())
  syncTitleBar()
  onThemeChange(syncTitleBar)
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
