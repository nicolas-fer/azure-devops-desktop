// Editor rich text (contentEditable) com @menção de pessoas e #work item.
import { useEffect, useRef, useState } from 'react'
import { AdoIcon } from '@/components/AdoIcon'
import { Textarea, Loading, cx } from '@/components/ui'
import { webItemUrl } from '../lib'
import { PeopleResults, useWorkItemSearch, type PickedIdentity } from './people'

const clean = (html: string) =>
  html
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<iframe[\s\S]*?<\/iframe>/gi, '')
    .replace(/\son\w+="[^"]*"/gi, '')
    .replace(/\son\w+='[^']*'/gi, '')
    .replace(/javascript:/gi, '')

type Trigger = { kind: '@' | '#'; text: string }

function currentTrigger(root: HTMLElement): { trig: Trigger; node: Text; start: number; end: number } | null {
  const sel = window.getSelection()
  if (!sel || !sel.rangeCount || !sel.isCollapsed) return null
  const node = sel.anchorNode
  if (!node || node.nodeType !== Node.TEXT_NODE || !root.contains(node)) return null
  const end = sel.anchorOffset
  const before = (node as Text).data.slice(0, end)
  const m = before.match(/(^|\s)([@#])([^\s@#]{0,30})$/)
  if (!m) return null
  const start = end - m[2]!.length - m[3]!.length
  return { trig: { kind: m[2] as '@' | '#', text: m[3]! }, node: node as Text, start, end }
}

export function RichEditor({
  value,
  onChange,
  org,
  project,
  placeholder,
  minHeight = 96,
  readOnly,
  onSubmit,
  label,
  invalid
}: {
  value: string
  onChange: (html: string) => void
  org: string
  project: string
  placeholder?: string
  minHeight?: number
  readOnly?: boolean
  /** Ctrl+Enter dentro do editor (ex.: enviar comentário). */
  onSubmit?: () => void
  label: string
  invalid?: boolean
}) {
  const ref = useRef<HTMLDivElement>(null)
  const last = useRef<string>('')
  const [html, setHtml] = useState(false)
  const [trig, setTrig] = useState<ReturnType<typeof currentTrigger>>(null)

  useEffect(() => {
    const el = ref.current
    if (el && value !== last.current && el.innerHTML !== value) {
      el.innerHTML = clean(value ?? '')
      last.current = value ?? ''
    }
  })

  const emit = () => {
    const el = ref.current
    if (!el) return
    const v = el.innerHTML === '<br>' ? '' : el.innerHTML
    last.current = v
    onChange(v)
  }
  const cmd = (c: string, arg?: string) => {
    ref.current?.focus()
    document.execCommand(c, false, arg)
    emit()
  }
  const link = () => {
    const url = window.prompt('Endereço do link (https://…)')
    if (url && /^(https?:|mailto:)/i.test(url)) cmd('createLink', url)
  }
  const insertMention = (a: HTMLAnchorElement) => {
    if (!trig) return
    const range = document.createRange()
    range.setStart(trig.node, trig.start)
    range.setEnd(trig.node, trig.end)
    range.deleteContents()
    const space = document.createTextNode(' ')
    range.insertNode(space)
    range.insertNode(a)
    const sel = window.getSelection()
    const r = document.createRange()
    r.setStartAfter(space)
    r.collapse(true)
    sel?.removeAllRanges()
    sel?.addRange(r)
    setTrig(null)
    emit()
  }
  const pickPerson = (p: PickedIdentity) => {
    const a = document.createElement('a')
    a.href = '#'
    a.setAttribute('data-vss-mention', 'version:2.0,' + p.id)
    a.textContent = '@' + p.displayName
    insertMention(a)
  }
  const pickItem = (id: number) => {
    const a = document.createElement('a')
    a.href = webItemUrl(org, project, id)
    a.setAttribute('data-vss-mention', 'version:2.0,workitem,' + id)
    a.textContent = '#' + id
    insertMention(a)
  }

  if (html)
    return (
      <div className="flex flex-col gap-1">
        <Textarea value={value ?? ''} onChange={(e) => onChange(e.target.value)} className="min-h-40 font-mono text-[12.5px]" aria-label={label + ' (HTML)'} />
        <button type="button" className="self-start text-[12px] text-link hover:text-link-hover hover:underline" onClick={() => setHtml(false)}>
          Voltar ao editor visual
        </button>
      </div>
    )

  const tb = 'inline-flex size-6 items-center justify-center rounded-sm text-muted hover:bg-fill hover:text-fg'
  return (
    <div className={cx('relative rounded-sm border border-field-border bg-field focus-within:border-accent focus-within:shadow-[0_0_0_3px_var(--color-focus-halo),0_0_0_1px_var(--color-focus)]', invalid ? 'border-zone-fail' : 'border-border')}>
      {!readOnly && (
        <div className="flex items-center gap-0.5 border-b border-border px-1 py-0.5" role="toolbar" aria-label={'Formatação de ' + label}>
          <button type="button" title="Negrito" className={tb} onMouseDown={(e) => e.preventDefault()} onClick={() => cmd('bold')}>
            <AdoIcon name="Bold" className="size-3.5" />
          </button>
          <button type="button" title="Itálico" className={tb} onMouseDown={(e) => e.preventDefault()} onClick={() => cmd('italic')}>
            <AdoIcon name="Italic" className="size-3.5" />
          </button>
          <button type="button" title="Sublinhado" className={tb} onMouseDown={(e) => e.preventDefault()} onClick={() => cmd('underline')}>
            <AdoIcon name="Underline" className="size-3.5" />
          </button>
          <button type="button" title="Lista" className={tb} onMouseDown={(e) => e.preventDefault()} onClick={() => cmd('insertUnorderedList')}>
            <AdoIcon name="List" className="size-3.5" />
          </button>
          <button type="button" title="Lista numerada" className={tb} onMouseDown={(e) => e.preventDefault()} onClick={() => cmd('insertOrderedList')}>
            <AdoIcon name="NumberedList" className="size-3.5" />
          </button>
          <button type="button" title="Link" className={tb} onMouseDown={(e) => e.preventDefault()} onClick={link}>
            <AdoIcon name="Link" className="size-3.5" />
          </button>
          <span className="flex-1" />
          <button type="button" title="Editar HTML" className={tb} onClick={() => setHtml(true)}>
            <AdoIcon name="Code" className="size-3.5" />
          </button>
        </div>
      )}
      <div
        ref={ref}
        role="textbox"
        aria-multiline="true"
        aria-label={label}
        aria-invalid={invalid || undefined}
        contentEditable={!readOnly}
        suppressContentEditableWarning
        data-placeholder={placeholder}
        style={{ minHeight }}
        className={cx('prose-ado px-3 py-2 text-sm outline-none empty:before:text-muted empty:before:content-[attr(data-placeholder)]', readOnly && 'bg-surface-2 opacity-70')}
        onInput={() => {
          emit()
          setTrig(ref.current ? currentTrigger(ref.current) : null)
        }}
        onBlur={() => setTimeout(() => setTrig(null), 200)}
        onKeyDown={(e) => {
          if (trig && e.key === 'Escape') {
            e.stopPropagation()
            setTrig(null)
          }
          if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && onSubmit) {
            e.preventDefault()
            e.stopPropagation()
            onSubmit()
          }
        }}
        onPaste={(e) => {
          const t = e.clipboardData.getData('text/plain')
          if (t) {
            e.preventDefault()
            document.execCommand('insertText', false, t)
          }
        }}
      />
      {trig && (
        <div className="absolute right-2 bottom-2 left-2 z-30 max-h-56 translate-y-full overflow-auto rounded-md bg-surface py-1 shadow-callout">
          {trig.trig.kind === '@' ? <PeopleResults org={org} text={trig.trig.text} onPick={pickPerson} /> : <ItemResults org={org} project={project} text={trig.trig.text} onPick={pickItem} />}
        </div>
      )}
    </div>
  )
}

function ItemResults({ org, project, text, onPick }: { org: string; project: string; text: string; onPick: (id: number) => void }) {
  const q = useWorkItemSearch(org, project, text)
  if (!text) return <div className="px-2 py-1 text-[12px] text-muted">Digite o ID ou parte do título</div>
  if (q.isLoading) return <Loading label="Buscando…" />
  if (!q.data?.length) return <div className="px-2 py-1 text-[12px] text-muted">Nenhum item encontrado</div>
  return (
    <>
      {q.data.map((w) => (
        <button key={w.id} type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => onPick(w.id)} className="flex w-full items-center gap-2 px-2 py-1 text-left hover:bg-fill">
          <span className="narrow text-muted">#{w.id}</span>
          <span className="min-w-0 flex-1 truncate text-[12.5px]">{w.fields['System.Title']}</span>
          <span className="text-[12px] text-muted">{w.fields['System.State']}</span>
        </button>
      ))}
    </>
  )
}
