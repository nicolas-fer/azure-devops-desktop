import { useEffect, useRef } from 'react'

/** Destinos dos atalhos "g <letra>" (como no portal do Azure DevOps). */
export type GoTarget = 'boards' | 'repos' | 'pipelines' | 'home' | 'settings'

const GO_KEYS: Record<string, GoTarget> = { w: 'boards', c: 'repos', b: 'pipelines', h: 'home', s: 'settings' }
const SEQUENCE_MS = 1500

/** Foco em campo de texto (inclui editores Monaco e terminal): os atalhos de uma tecla não disparam. */
export function isTypingTarget(t: EventTarget | null): boolean {
  const el = t as HTMLElement | null
  if (!el || typeof el.closest !== 'function') return false
  if (el.isContentEditable) return true
  const tag = el.tagName
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true
  return !!el.closest('[contenteditable=""],[contenteditable="true"],[role="textbox"],[role="combobox"],.monaco-editor,.xterm')
}

/**
 * Atalhos do portal: "?" (ajuda), "g w|c|b|h|s" (ir para), "s" ou "/" (buscar).
 * Só valem na aba ativa, sem modificadores e fora de campos de texto.
 */
export function useShortcuts(opts: { active: boolean; onHelp: () => void; onSearch: () => void; onGo: (t: GoTarget) => void }) {
  const ref = useRef(opts)
  ref.current = opts
  const pendingG = useRef(0)

  useEffect(() => {
    if (!opts.active) return
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented) return
      if (isTypingTarget(e.target)) return
      // Com um diálogo aberto os atalhos ficam quietos (Esc fecha o diálogo)
      if (document.querySelector('[role="dialog"]')) return
      const { onHelp, onSearch, onGo } = ref.current

      if (e.key === '?') {
        e.preventDefault()
        pendingG.current = 0
        onHelp()
        return
      }
      if (e.shiftKey) {
        pendingG.current = 0
        return
      }
      const key = e.key.toLowerCase()
      if (pendingG.current && Date.now() - pendingG.current < SEQUENCE_MS) {
        pendingG.current = 0
        const target = GO_KEYS[key]
        if (target) {
          e.preventDefault()
          onGo(target)
          return
        }
      } else {
        pendingG.current = 0
      }
      if (key === 'g') {
        pendingG.current = Date.now()
      } else if (key === 's' || key === '/') {
        e.preventDefault()
        onSearch()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [opts.active])
}

export const SHORTCUT_GROUPS: { title: string; items: { keys: string[][]; label: string }[] }[] = [
  {
    title: 'Navegação',
    items: [
      { keys: [['g', 'h']], label: 'Ir para a home da organização' },
      { keys: [['g', 'w']], label: 'Ir para Boards' },
      { keys: [['g', 'c']], label: 'Ir para Repos' },
      { keys: [['g', 'b']], label: 'Ir para Pipelines' },
      { keys: [['g', 's']], label: 'Ir para as configurações do projeto' },
      { keys: [['Alt', '←'], ['Alt', '→']], label: 'Voltar e avançar' }
    ]
  },
  {
    title: 'Busca e dados',
    items: [
      { keys: [['s'], ['/'], ['Ctrl', 'K']], label: 'Focar a busca' },
      { keys: [['F5'], ['Ctrl', 'R']], label: 'Recarregar os dados' },
      { keys: [['?']], label: 'Mostrar os atalhos de teclado' }
    ]
  },
  {
    title: 'Abas',
    items: [
      { keys: [['Ctrl', 'T']], label: 'Nova aba' },
      { keys: [['Ctrl', 'W']], label: 'Fechar a aba' },
      { keys: [['Ctrl', 'Tab']], label: 'Próxima aba' }
    ]
  }
]
