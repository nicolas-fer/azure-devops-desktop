import { useId, useState } from 'react'
import { ArrowDown, ArrowUp, Group, Ungroup } from 'lucide-react'
import { AdoIcon } from '@/components/AdoIcon'
import { Button, Field, Input, Select } from '@/components/ui'
import { flattenClauseOps, MACROS, MODES, newClause, newDef, QUERY_TYPES, type Clause, type FieldInfo, type QueryDef, type QueryType } from './model'
import type { RelType } from './hooks'

export interface Suggest {
  states: string[]
  types: string[]
  people: string[]
  areas: string[]
  iterations: string[]
}

export function valueSuggestions(f: FieldInfo | undefined, s: Suggest): string[] {
  if (!f) return []
  const ref = f.referenceName
  if (ref === 'System.State') return s.states
  if (ref === 'System.WorkItemType') return s.types
  if (ref === 'System.TeamProject') return ['@Project']
  if (ref === 'System.AreaPath') return s.areas
  if (ref === 'System.IterationPath') return ['@CurrentIteration', '@CurrentIteration - 1', '@CurrentIteration + 1', ...s.iterations]
  if (f.isIdentity || f.type === 'identity') return ['@Me', ...s.people]
  if (f.type === 'dateTime') return ['@Today', '@Today - 7', '@Today - 30', '@StartOfWeek', '@StartOfMonth', '@StartOfYear']
  return MACROS
}

function ClauseGrid({ title, clauses, onChange, fields, fieldList, suggest, prefixHint }: { title: string; clauses: Clause[]; onChange: (c: Clause[]) => void; fields: Map<string, FieldInfo>; fieldList: FieldInfo[]; suggest: Suggest; prefixHint?: string }) {
  const [sel, setSel] = useState<Set<string>>(new Set())
  const uid = useId()
  const set = (id: string, patch: Partial<Clause>) => onChange(clauses.map((c) => (c.id === id ? { ...c, ...patch } : c)))
  const selected = clauses.filter((c) => sel.has(c.id))
  const toggle = (id: string) => setSel((p) => (p.has(id) ? new Set([...p].filter((x) => x !== id)) : new Set([...p, id])))
  const group = () => {
    if (!selected.length) return
    onChange(clauses.map((c) => (sel.has(c.id) ? { ...c, indent: c.indent + 1 } : c)))
  }
  const ungroup = () => onChange(clauses.map((c) => (sel.has(c.id) && c.indent > 0 ? { ...c, indent: c.indent - 1 } : c)))
  const remove = (id: string) => {
    onChange(clauses.filter((c) => c.id !== id))
    setSel((p) => new Set([...p].filter((x) => x !== id)))
  }
  const move = (i: number, d: -1 | 1) => {
    const j = i + d
    if (j < 0 || j >= clauses.length) return
    const next = [...clauses]
    ;[next[i], next[j]] = [next[j], next[i]]
    onChange(next)
  }
  return (
    <div className="border-b border-border">
      <div className="flex items-center gap-2 px-3 py-2">
        <span className="text-sm font-semibold flex-1">{title}</span>
        <Button size="sm" icon={<Group className="size-3.5" />} disabled={!selected.length} onClick={group}>
          Agrupar
        </Button>
        <Button size="sm" icon={<Ungroup className="size-3.5" />} disabled={!selected.some((c) => c.indent > 0)} onClick={ungroup}>
          Desagrupar
        </Button>
        <Button size="sm" icon={<AdoIcon name="CalculatorAddition" size={14} />} onClick={() => onChange([...clauses, newClause({ indent: clauses[clauses.length - 1]?.indent ?? 0 })])}>
          Adicionar cláusula
        </Button>
      </div>
      {clauses.length === 0 && <p className="px-3 pb-3 text-[12px] text-muted">Sem filtros: {prefixHint ?? 'todos os work items do escopo serão retornados.'}</p>}
      {clauses.map((c, i) => {
        const f = fields.get(c.field)
        const ops = flattenClauseOps(f)
        const sug = valueSuggestions(f, suggest)
        const listId = uid + c.id
        return (
          <div key={c.id} className="flex items-center gap-2 px-3 py-1 hover:bg-surface-2" style={{ paddingLeft: 12 + c.indent * 20 }}>
            <input type="checkbox" aria-label="Selecionar cláusula" checked={sel.has(c.id)} onChange={() => toggle(c.id)} />
            <div className="w-16 shrink-0">
              {i === 0 || (i > 0 && clauses[i - 1].indent < c.indent && false) ? (
                <span className="text-[12px] text-muted">Onde</span>
              ) : (
                <Select aria-label="E/Ou" value={c.logic} onChange={(e) => set(c.id, { logic: e.target.value as 'AND' | 'OR' })}>
                  <option value="AND">E</option>
                  <option value="OR">Ou</option>
                </Select>
              )}
            </div>
            <Select aria-label="Campo" className="w-56" value={c.field} onChange={(e) => set(c.id, { field: e.target.value, op: flattenClauseOps(fields.get(e.target.value)).includes(c.op) ? c.op : flattenClauseOps(fields.get(e.target.value))[0], value: '' })}>
              {!fields.has(c.field) && c.field && <option value={c.field}>{c.field}</option>}
              {fieldList.map((x) => (
                <option key={x.referenceName} value={x.referenceName}>
                  {x.name}
                </option>
              ))}
            </Select>
            <Select aria-label="Operador" className="w-40" value={c.op} onChange={(e) => set(c.id, { op: e.target.value })}>
              {!ops.includes(c.op) && <option value={c.op}>{c.op}</option>}
              {ops.map((o) => (
                <option key={o} value={o}>
                  {o}
                </option>
              ))}
            </Select>
            <Input aria-label="Valor" className="min-w-0 flex-1" list={listId} value={c.value} placeholder={/^(not )?in$/i.test(c.op) ? 'valores separados por ;' : 'valor ou macro (@Me, @Today…)'} onChange={(e) => set(c.id, { value: e.target.value })} />
            <datalist id={listId}>
              {sug.slice(0, 300).map((v) => (
                <option key={v} value={v} />
              ))}
            </datalist>
            <button type="button" title="Mover para cima" className="text-muted hover:text-fg disabled:opacity-30" disabled={i === 0} onClick={() => move(i, -1)}>
              <ArrowUp className="size-3.5" />
            </button>
            <button type="button" title="Mover para baixo" className="text-muted hover:text-fg disabled:opacity-30" disabled={i === clauses.length - 1} onClick={() => move(i, 1)}>
              <ArrowDown className="size-3.5" />
            </button>
            <button type="button" title="Remover cláusula" className="text-muted hover:text-fail-ink" onClick={() => remove(c.id)}>
              <AdoIcon name="Delete" size={14} />
            </button>
          </div>
        )
      })}
    </div>
  )
}

export function VisualEditor({ def, onChange, fields, fieldList, relTypes, suggest }: { def: QueryDef; onChange: (d: QueryDef) => void; fields: Map<string, FieldInfo>; fieldList: FieldInfo[]; relTypes: RelType[]; suggest: Suggest }) {
  const changeType = (type: QueryType) => {
    if (type === def.type) return
    const base = newDef(type)
    onChange({ ...def, type, mode: base.mode, linkTypes: base.linkTypes })
  }
  const toggleLink = (ref: string) => onChange({ ...def, linkTypes: def.linkTypes.includes(ref) ? def.linkTypes.filter((x) => x !== ref) : [...def.linkTypes, ref] })
  const links = def.type !== 'flat'
  return (
    <div className="min-h-0 flex-1 overflow-auto">
      <div className="flex flex-wrap items-end gap-4 border-b border-border px-3 py-3">
        <Field label="Tipo de query" className="w-72">
          <Select value={def.type} onChange={(e) => changeType(e.target.value as QueryType)}>
            {QUERY_TYPES.map((t) => (
              <option key={t.key} value={t.key}>
                {t.label}
              </option>
            ))}
          </Select>
        </Field>
        <label className="flex h-8 items-center gap-2 text-sm">
          <input type="checkbox" checked={def.allProjects} onChange={(e) => onChange({ ...def, allProjects: e.target.checked })} />
          Consultar entre projetos
        </label>
        {links && MODES[def.type].length > 0 && (
          <Field label={def.type === 'tree' ? 'Modo da árvore' : 'Filtros de links'} className="w-96">
            <Select value={def.mode} onChange={(e) => onChange({ ...def, mode: e.target.value })}>
              {MODES[def.type].map((m) => (
                <option key={m.key} value={m.key}>
                  {m.label}
                </option>
              ))}
            </Select>
          </Field>
        )}
      </div>
      <ClauseGrid title={links ? 'Filtros para work items de origem' : 'Filtros'} clauses={def.clauses} onChange={(clauses) => onChange({ ...def, clauses })} fields={fields} fieldList={fieldList} suggest={suggest} />
      {links && (
        <>
          <div className="border-b border-border px-3 py-2">
            <div className="text-sm font-semibold pb-1">{def.type === 'tree' ? 'Tipo de link da árvore' : 'Tipos de link'}</div>
            {def.type === 'tree' ? (
              <Select aria-label="Tipo de link" className="w-72" value={def.linkTypes[0] ?? ''} onChange={(e) => onChange({ ...def, linkTypes: [e.target.value] })}>
                {relTypes.map((r) => (
                  <option key={r.referenceName} value={r.referenceName}>
                    {r.name}
                  </option>
                ))}
              </Select>
            ) : (
              <div className="grid grid-cols-2 gap-x-6 gap-y-1 md:grid-cols-3">
                {relTypes.map((r) => (
                  <label key={r.referenceName} className="flex items-center gap-2 text-sm">
                    <input type="checkbox" checked={def.linkTypes.includes(r.referenceName)} onChange={() => toggleLink(r.referenceName)} />
                    {r.name}
                  </label>
                ))}
                {!def.linkTypes.length && <span className="col-span-full text-[12px] text-muted">Nenhum tipo marcado: todos os tipos de link são considerados.</span>}
              </div>
            )}
          </div>
          <ClauseGrid title="Filtros para work items de destino (links)" clauses={def.linkClauses} onChange={(linkClauses) => onChange({ ...def, linkClauses })} fields={fields} fieldList={fieldList} suggest={suggest} prefixHint="todos os work items ligados serão considerados." />
        </>
      )}
    </div>
  )
}
