// Configurações > Cartões: Campos por tipo (cardsettings), Estilos e Cores de tag (cardrulesettings).
import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { ArrowDown, ArrowUp } from 'lucide-react'
import { AdoIcon } from '@/components/AdoIcon'
import { ado } from '@/lib/api'
import { Button, ErrorBox, IconButton, Input, Loading, Select } from '@/components/ui'
import {
  boardPath,
  isOn,
  useCardRules,
  useCardSettings,
  useFieldDefs,
  type CardField,
  type CardRuleSettings,
  type CardSettings,
  type FillRule,
  type TagStyle
} from './boardApi'
import { errMsg, SaveBar, SectionTitle, type SettingsCtx } from './SettingsShared'

// ---------------------------------------------------------------- Campos

function FieldsEditor({ ctx, initial }: { ctx: SettingsCtx; initial: CardSettings }) {
  const qc = useQueryClient()
  const defs = useFieldDefs(ctx.org, ctx.project)
  const [cards, setCards] = useState<Record<string, CardField[]>>(() => JSON.parse(JSON.stringify(initial.cards ?? {})))
  const [type, setType] = useState(ctx.types[0] ?? '')
  const [add, setAdd] = useState('')
  const list = cards[type] ?? []
  const setList = (l: CardField[]) => setCards({ ...cards, [type]: l })
  const nameOf = (ref: string) => defs.data?.find((d) => d.referenceName === ref)?.name ?? ref
  const move = (i: number, d: number) => {
    const l = [...list]
    const j = i + d
    if (j < 0 || j >= l.length) return
    ;[l[i], l[j]] = [l[j]!, l[i]!]
    setList(l)
  }
  const save = useMutation({
    mutationFn: () => ado({ org: ctx.org, path: `${boardPath(ctx.project, ctx.team, ctx.board.id)}/cardsettings`, method: 'PUT', body: { cards } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: [ctx.org, ctx.project, 'wi-board-cardsettings'] })
  })
  const options = (defs.data ?? []).filter((d) => !list.some((f) => f.fieldIdentifier === d.referenceName)).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))
  return (
    <div>
      <SectionTitle title="Campos" hint="Campos mostrados no cartão de cada tipo de item, na ordem em que aparecem." />
      <div className="mb-3 flex items-center gap-2">
        <Select value={type} onChange={(e) => setType(e.target.value)} aria-label="Tipo de item">
          {ctx.types.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </Select>
      </div>
      {list.length === 0 && <div className="mb-2 text-[12px] text-muted">Sem campos configurados: o quadro usa ID, título, responsável, tags e esforço.</div>}
      <ul className="mb-3 flex flex-col border-y border-border">
        {list.map((f, i) => (
          <li key={f.fieldIdentifier} className="flex h-8 items-center gap-2 border-b border-border px-1 last:border-b-0">
            <span className="min-w-0 flex-1 truncate">{nameOf(f.fieldIdentifier)}</span>
            <span className="text-[12px] text-muted">{f.fieldIdentifier}</span>
            <IconButton title="Subir" onClick={() => move(i, -1)} disabled={i === 0}>
              <ArrowUp className="size-3.5" />
            </IconButton>
            <IconButton title="Descer" onClick={() => move(i, 1)} disabled={i === list.length - 1}>
              <ArrowDown className="size-3.5" />
            </IconButton>
            <IconButton title="Remover campo" onClick={() => setList(list.filter((_, k) => k !== i))}>
              <AdoIcon name="Delete" size={14} />
            </IconButton>
          </li>
        ))}
      </ul>
      <div className="flex items-center gap-2">
        <Select value={add} onChange={(e) => setAdd(e.target.value)} className="w-72" aria-label="Campo a adicionar">
          <option value="">Adicionar campo…</option>
          {options.map((d) => (
            <option key={d.referenceName} value={d.referenceName}>
              {d.name}
            </option>
          ))}
        </Select>
        <Button
          icon={<AdoIcon name="CalculatorAddition" size={14} />}
          disabled={!add}
          onClick={() => {
            setList([...list, { fieldIdentifier: add }])
            setAdd('')
          }}
        >
          Adicionar
        </Button>
      </div>
      <SaveBar onSave={() => save.mutate()} saving={save.isPending} error={save.isError ? errMsg(save.error) : null} saved={save.isSuccess} />
    </div>
  )
}

export function CardFieldsSection({ ctx }: { ctx: SettingsCtx }) {
  const q = useCardSettings(ctx.org, ctx.project, ctx.team, ctx.board.id)
  if (q.isLoading) return <Loading />
  if (q.isError || !q.data) return <ErrorBox error={q.error} onRetry={() => q.refetch()} />
  return <FieldsEditor ctx={ctx} initial={q.data} />
}

// ---------------------------------------------------------------- Regras (estilos e cores de tag)

function useSaveRules(ctx: SettingsCtx) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (rules: { fill: FillRule[]; tagStyle: TagStyle[] }) =>
      ado({ org: ctx.org, path: `${boardPath(ctx.project, ctx.team, ctx.board.id)}/cardrulesettings`, method: 'PATCH', body: { rules } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: [ctx.org, ctx.project, 'wi-board-cardrules'] })
  })
}

const OPERATORS = ['=', '<>', 'Contains', 'Does Not Contain', '>', '<', '>=', '<=', 'In']
const colorOf = (s?: Record<string, string>) => s?.['background-color'] ?? '#ffffff'

function StylesEditor({ ctx, initial }: { ctx: SettingsCtx; initial: CardRuleSettings }) {
  const defs = useFieldDefs(ctx.org, ctx.project)
  const [fill, setFill] = useState<FillRule[]>(() => JSON.parse(JSON.stringify(initial.rules?.fill ?? [])))
  const tagStyle = initial.rules?.tagStyle ?? []
  const [nf, setNf] = useState({ name: '', field: 'System.Tags', op: 'Contains', value: '' })
  const save = useSaveRules(ctx)
  const upd = (i: number, patch: Partial<FillRule>) => setFill(fill.map((r, k) => (k === i ? { ...r, ...patch } : r)))
  const move = (i: number, d: number) => {
    const l = [...fill]
    const j = i + d
    if (j < 0 || j >= l.length) return
    ;[l[i], l[j]] = [l[j]!, l[i]!]
    setFill(l)
  }
  return (
    <div>
      <SectionTitle title="Estilos" hint="Regras de cor de fundo dos cartões. A primeira regra habilitada que casar com o item vale." />
      <ul className="mb-3 flex flex-col border-y border-border">
        {fill.length === 0 && <li className="px-1 py-2 text-[12px] text-muted">Nenhuma regra de estilo.</li>}
        {fill.map((r, i) => (
          <li key={r.id ?? i} className="flex items-center gap-2 border-b border-border px-1 py-1.5 last:border-b-0">
            <input type="checkbox" checked={isOn(r.isEnabled)} onChange={(e) => upd(i, { isEnabled: e.target.checked })} aria-label={`Habilitar ${r.name}`} />
            <Input value={r.name} onChange={(e) => upd(i, { name: e.target.value })} className="w-44" aria-label="Nome da regra" />
            <input
              type="color"
              value={colorOf(r.settings)}
              onChange={(e) => upd(i, { settings: { ...(r.settings ?? {}), 'background-color': e.target.value } })}
              aria-label="Cor de fundo"
              className="h-7 w-9 cursor-pointer rounded-sm border border-border bg-surface"
            />
            <span className="min-w-0 flex-1 truncate text-[12px] text-muted" title={r.filter}>
              {r.filter ?? r.clauses?.map((c) => `${c.fieldName} ${c.operator} ${c.value}`).join(' e ')}
            </span>
            <IconButton title="Subir" onClick={() => move(i, -1)} disabled={i === 0}>
              <ArrowUp className="size-3.5" />
            </IconButton>
            <IconButton title="Descer" onClick={() => move(i, 1)} disabled={i === fill.length - 1}>
              <ArrowDown className="size-3.5" />
            </IconButton>
            <IconButton title="Excluir regra" onClick={() => setFill(fill.filter((_, k) => k !== i))}>
              <AdoIcon name="Delete" size={14} />
            </IconButton>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-center gap-2">
        <Input value={nf.name} onChange={(e) => setNf({ ...nf, name: e.target.value })} placeholder="Nome da regra" className="w-40" aria-label="Nome da nova regra" />
        <Select value={nf.field} onChange={(e) => setNf({ ...nf, field: e.target.value })} className="w-44" aria-label="Campo do critério">
          {(defs.data ?? []).map((d) => (
            <option key={d.referenceName} value={d.referenceName}>
              {d.name}
            </option>
          ))}
        </Select>
        <Select value={nf.op} onChange={(e) => setNf({ ...nf, op: e.target.value })} className="w-36" aria-label="Operador">
          {OPERATORS.map((o) => (
            <option key={o}>{o}</option>
          ))}
        </Select>
        <Input value={nf.value} onChange={(e) => setNf({ ...nf, value: e.target.value })} placeholder="Valor" className="w-32" aria-label="Valor do critério" />
        <Button
          icon={<AdoIcon name="CalculatorAddition" size={14} />}
          disabled={!nf.name.trim() || !nf.value.trim()}
          onClick={() => {
            setFill([
              ...fill,
              {
                name: nf.name.trim(),
                isEnabled: true,
                filter: `[${nf.field}] ${nf.op} '${nf.value.replace(/'/g, "''")}'`,
                clauses: [{ logicalOperator: 'AND', fieldName: nf.field, operator: nf.op, value: nf.value, index: 0 }],
                settings: { 'background-color': '#dbeafe' }
              }
            ])
            setNf({ ...nf, name: '', value: '' })
          }}
        >
          Nova regra
        </Button>
      </div>
      <SaveBar onSave={() => save.mutate({ fill, tagStyle })} saving={save.isPending} error={save.isError ? errMsg(save.error) : null} saved={save.isSuccess} />
    </div>
  )
}

function TagsEditor({ ctx, initial }: { ctx: SettingsCtx; initial: CardRuleSettings }) {
  const [tags, setTags] = useState<TagStyle[]>(() => JSON.parse(JSON.stringify(initial.rules?.tagStyle ?? [])))
  const fill = initial.rules?.fill ?? []
  const [name, setName] = useState('')
  const save = useSaveRules(ctx)
  const upd = (i: number, patch: Partial<TagStyle>) => setTags(tags.map((t, k) => (k === i ? { ...t, ...patch } : t)))
  return (
    <div>
      <SectionTitle title="Cores de tag" hint="Cor de fundo de cada tag nos cartões." />
      <ul className="mb-3 flex flex-col border-y border-border">
        {tags.length === 0 && <li className="px-1 py-2 text-[12px] text-muted">Nenhuma cor de tag.</li>}
        {tags.map((t, i) => (
          <li key={t.name} className="flex items-center gap-2 border-b border-border px-1 py-1.5 last:border-b-0">
            <input type="checkbox" checked={isOn(t.isEnabled)} onChange={(e) => upd(i, { isEnabled: e.target.checked })} aria-label={`Habilitar ${t.name}`} />
            <span className="min-w-0 flex-1 truncate">{t.name}</span>
            <input
              type="color"
              value={colorOf(t.settings)}
              onChange={(e) => upd(i, { settings: { ...(t.settings ?? {}), 'background-color': e.target.value } })}
              aria-label={`Cor da tag ${t.name}`}
              className="h-7 w-9 cursor-pointer rounded-sm border border-border bg-surface"
            />
            <IconButton title="Remover cor da tag" onClick={() => setTags(tags.filter((_, k) => k !== i))}>
              <AdoIcon name="Delete" size={14} />
            </IconButton>
          </li>
        ))}
      </ul>
      <div className="flex items-center gap-2">
        <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nome da tag" className="w-56" aria-label="Nome da tag" />
        <Button
          icon={<AdoIcon name="CalculatorAddition" size={14} />}
          disabled={!name.trim() || tags.some((t) => t.name.toLowerCase() === name.trim().toLowerCase())}
          onClick={() => {
            setTags([...tags, { name: name.trim(), isEnabled: true, settings: { 'background-color': '#2f6fde' } }])
            setName('')
          }}
        >
          Adicionar
        </Button>
      </div>
      <SaveBar onSave={() => save.mutate({ fill, tagStyle: tags })} saving={save.isPending} error={save.isError ? errMsg(save.error) : null} saved={save.isSuccess} />
    </div>
  )
}

export function CardRulesSection({ ctx, kind }: { ctx: SettingsCtx; kind: 'styles' | 'tags' }) {
  const q = useCardRules(ctx.org, ctx.project, ctx.team, ctx.board.id)
  if (q.isLoading) return <Loading />
  if (q.isError || !q.data) return <ErrorBox error={q.error} onRetry={() => q.refetch()} />
  return kind === 'styles' ? <StylesEditor ctx={ctx} initial={q.data} /> : <TagsEditor ctx={ctx} initial={q.data} />
}
