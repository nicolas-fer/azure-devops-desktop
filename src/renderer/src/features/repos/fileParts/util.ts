// Helpers de caminho, tamanho e conversão usados pelas peças da tela Arquivos.
export const normPath = (p: string) => p.replace(/\/+$/, '') || '/'
/** Caminho absoluto a partir do splat da rota ("src/a.cs" → "/src/a.cs"). */
export const toItemPath = (splat: string) => '/' + splat.replace(/^\/+|\/+$/g, '')
export const encodePath = (p: string) => p.split('/').filter(Boolean).map(encodeURIComponent).join('/')
export const parentOf = (p: string) => {
  const n = normPath(p)
  const i = n.lastIndexOf('/')
  return i <= 0 ? '/' : n.slice(0, i)
}
export const baseName = (p: string) => normPath(p).split('/').pop() ?? ''
export const joinPath = (folder: string, name: string) => {
  const f = normPath(folder)
  return (f === '/' ? '' : f) + '/' + name.trim().replace(/^\/+|\/+$/g, '')
}
export const IMAGE_RE = /\.(png|jpe?g|gif|webp|svg|ico|bmp)$/i
export const MD_RE = /\.(md|markdown|mdown)$/i
export const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e))

export function formatBytes(n?: number) {
  if (n === undefined) return ''
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`
  return `${(n / 1024 / 1024).toFixed(1)} MB`
}

export function fileToBase64(f: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => {
      const s = String(r.result)
      resolve(s.slice(s.indexOf(',') + 1))
    }
    r.onerror = () => reject(r.error)
    r.readAsDataURL(f)
  })
}

/** Texto (UTF-8) → base64, em blocos para não estourar a pilha com arquivos grandes. */
export function textToBase64(s: string): string {
  const bytes = new TextEncoder().encode(s)
  let bin = ''
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(bin)
}

export async function copyText(s: string) {
  await navigator.clipboard.writeText(s).catch(() => undefined)
}

/** Intervalo de linhas de um hash "#L10" ou "#L10-L20". */
export function parseLineHash(hash: string): { from: number; to: number } | null {
  const m = /^#L(\d+)(?:-L?(\d+))?$/i.exec(hash)
  if (!m) return null
  const from = Number(m[1])
  const to = m[2] ? Number(m[2]) : from
  return { from: Math.min(from, to), to: Math.max(from, to) }
}
