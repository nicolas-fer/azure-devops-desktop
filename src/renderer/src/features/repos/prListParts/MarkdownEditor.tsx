// Descrição em Markdown com barra de formatação e pré-visualização.
import { useRef, useState, type ReactNode } from 'react'
import { Heading2, Quote } from 'lucide-react'
import { IconButton, Markdown, Textarea, cx } from '@/components/ui'
import { AdoIcon } from '@/components/AdoIcon'

export const DESCRIPTION_MAX = 4000

export function MarkdownEditor({ value, onChange, rows = 8 }: { value: string; onChange: (v: string) => void; rows?: number }) {
  const wrapRef = useRef<HTMLDivElement>(null)
  const area = () => wrapRef.current?.querySelector('textarea') ?? null
  const [preview, setPreview] = useState(false)

  const edit = (fn: (sel: string, before: string) => { text: string; select?: [number, number] }) => {
    const ta = area()
    const start = ta?.selectionStart ?? value.length
    const end = ta?.selectionEnd ?? value.length
    const r = fn(value.slice(start, end), value.slice(0, start))
    const next = value.slice(0, start) + r.text + value.slice(end)
    onChange(next.slice(0, DESCRIPTION_MAX))
    requestAnimationFrame(() => {
      if (!ta) return
      ta.focus()
      const [a, b] = r.select ?? [start + r.text.length, start + r.text.length]
      ta.setSelectionRange(start + a, start + b)
    })
  }
  const wrap = (a: string, b = a, ph = 'texto') => () =>
    edit((sel) => {
      const t = sel || ph
      return { text: a + t + b, select: [a.length, a.length + t.length] }
    })
  const line = (prefix: string, ph: string) => () =>
    edit((sel, before) => {
      const lead = before === '' || before.endsWith('\n') ? '' : '\n'
      const t = (sel || ph)
        .split('\n')
        .map((l, i) => (prefix === '1. ' ? `${i + 1}. ` : prefix) + l)
        .join('\n')
      return { text: lead + t, select: [lead.length, lead.length + t.length] }
    })
  const link = () =>
    edit((sel) => {
      const t = sel || 'texto do link'
      return { text: `[${t}](https://)`, select: [t.length + 3, t.length + 11] }
    })

  const tools: { title: string; icon: ReactNode; run: () => void }[] = [
    { title: 'Título', icon: <Heading2 className="size-3.5" />, run: line('## ', 'Título') },
    { title: 'Negrito', icon: <AdoIcon name="Bold" size={14} />, run: wrap('**') },
    { title: 'Itálico', icon: <AdoIcon name="Italic" size={14} />, run: wrap('_') },
    { title: 'Código', icon: <AdoIcon name="Code" size={14} />, run: wrap('`') },
    { title: 'Link', icon: <AdoIcon name="Link" size={14} />, run: link },
    { title: 'Lista', icon: <AdoIcon name="BulletedList" size={14} />, run: line('- ', 'item') },
    { title: 'Lista numerada', icon: <AdoIcon name="NumberedList" size={14} />, run: line('1. ', 'item') },
    { title: 'Citação', icon: <Quote className="size-3.5" />, run: line('> ', 'citação') }
  ]

  return (
    <div ref={wrapRef} className="rounded-sm border border-field-border bg-field">
      <div className="flex items-center gap-1 border-b border-border px-1 py-0.5">
        {tools.map((t) => (
          <IconButton key={t.title} title={t.title} disabled={preview} onClick={t.run}>
            {t.icon}
          </IconButton>
        ))}
        <div className="flex-1" />
        <div role="tablist" className="flex gap-3 pr-2 text-[12px]">
          {[
            [false, 'Editar'],
            [true, 'Pré-visualizar']
          ].map(([p, label]) => (
            <button
              key={String(label)}
              role="tab"
              type="button"
              aria-selected={preview === p}
              onClick={() => setPreview(p as boolean)}
              className={cx('border-b-2 py-1', preview === p ? 'border-accent font-semibold text-fg' : 'border-transparent text-muted hover:text-fg')}
            >
              {label as string}
            </button>
          ))}
        </div>
      </div>
      {preview ? (
        <div className="min-h-32 px-3 py-2">{value.trim() ? <Markdown>{value}</Markdown> : <span className="text-muted">Nada para pré-visualizar.</span>}</div>
      ) : (
        <Textarea rows={rows} maxLength={DESCRIPTION_MAX} className="rounded-none border-0 focus:ring-0" placeholder="Descreva as alterações (Markdown)" value={value} onChange={(e) => onChange(e.target.value)} />
      )}
      <div className="narrow border-t border-border px-2 py-0.5 text-right text-[12px] text-muted">
        {value.length}/{DESCRIPTION_MAX}
      </div>
    </div>
  )
}
