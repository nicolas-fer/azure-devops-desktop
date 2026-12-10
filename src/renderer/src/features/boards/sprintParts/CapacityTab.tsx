// Aba Capacidade: atividades (e horas por dia) por pessoa, folgas pessoais e do time, adicionar usuários,
// copiar do sprint anterior, Salvar e Desfazer.
import { useEffect, useMemo, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { AdoIcon } from '@/components/AdoIcon'
import { ado } from '@/lib/api'
import { Button, Empty, ErrorBox, IconButton, Input, Loading, Person, Select } from '@/components/ui'
import { wiKey, type TeamIteration } from '../lib'
import { Popover, MenuItem } from './Popover'
import {
  ACTIVITIES,
  capacityPath,
  day,
  errMsg,
  memberHours,
  useCapacity,
  useTeamDaysOff,
  useTeamMembers,
  type Capacity,
  type CapacityMember,
  type DayOff
} from './common'

const toIso = (d: string) => (d ? `${d}T00:00:00Z` : '')
const norm = (ms: CapacityMember[]) => JSON.stringify(ms.map((m) => [m.teamMember.id, (m.activities ?? []).map((a) => [a.name, Number(a.capacityPerDay) || 0]), (m.daysOff ?? []).map((d) => [day(d.start), day(d.end)])]))
const normOff = (d: DayOff[]) => JSON.stringify(d.map((x) => [day(x.start), day(x.end)]))

function DaysOffEditor({ value, onChange, label }: { value: DayOff[]; onChange: (v: DayOff[]) => void; label: string }) {
  return (
    <div className="flex flex-col gap-1">
      {value.map((d, i) => (
        <div key={i} className="flex items-center gap-1">
          <Input type="date" value={day(d.start)} aria-label={`${label}: início da folga`} className="w-36" onChange={(e) => onChange(value.map((x, j) => (j === i ? { start: toIso(e.target.value), end: day(x.end) < e.target.value ? toIso(e.target.value) : x.end } : x)))} />
          <span className="text-muted">a</span>
          <Input type="date" value={day(d.end)} min={day(d.start)} aria-label={`${label}: fim da folga`} className="w-36" onChange={(e) => onChange(value.map((x, j) => (j === i ? { ...x, end: toIso(e.target.value) } : x)))} />
          <IconButton title="Remover folga" onClick={() => onChange(value.filter((_, j) => j !== i))}>
            <AdoIcon name="Delete" size={14} />
          </IconButton>
        </div>
      ))}
      <div>
        <Button size="sm" variant="ghost" icon={<AdoIcon name="CalculatorAddition" size={14} />} onClick={() => onChange([...value, { start: '', end: '' }])}>
          Adicionar folga
        </Button>
      </div>
    </div>
  )
}

export function CapacityTab({ org, project, team, sprint, iterations }: { org: string; project: string; team: string; sprint: TeamIteration; iterations: TeamIteration[] }) {
  const qc = useQueryClient()
  const cap = useCapacity(org, project, team, sprint.id)
  const off = useTeamDaysOff(org, project, team, sprint.id)
  const members = useTeamMembers(org, project, team)
  const [draft, setDraft] = useState<CapacityMember[] | null>(null)
  const [draftOff, setDraftOff] = useState<DayOff[] | null>(null)
  const [msg, setMsg] = useState<string | null>(null)

  // Zera o rascunho ao trocar de sprint ou quando os dados salvos chegam
  useEffect(() => {
    setDraft(null)
    setDraftOff(null)
    setMsg(null)
  }, [sprint.id, cap.data, off.data])

  const base = cap.data?.teamMembers ?? []
  const rows = draft ?? base
  const offRows = draftOff ?? off.data ?? []
  const dirty = (draft !== null && norm(draft) !== norm(base)) || (draftOff !== null && normOff(draftOff) !== normOff(off.data ?? []))
  const patchRow = (id: string, fn: (m: CapacityMember) => CapacityMember) => setDraft(rows.map((m) => (m.teamMember.id === id ? fn(m) : m)))

  const missing = useMemo(() => (members.data ?? []).filter((m) => !rows.some((r) => r.teamMember.id === m.id)), [members.data, rows])
  const blank = (m: { id: string; displayName: string; uniqueName?: string; imageUrl?: string }): CapacityMember => ({ teamMember: m, activities: [{ name: 'Development', capacityPerDay: 0 }], daysOff: [] })

  const previous = useMemo(() => {
    const s = day(sprint.attributes?.startDate)
    return [...iterations].filter((i) => i.id !== sprint.id && day(i.attributes?.finishDate) !== '' && (s === '' || day(i.attributes?.finishDate) < s)).sort((a, b) => day(b.attributes?.finishDate).localeCompare(day(a.attributes?.finishDate)))[0]
  }, [iterations, sprint])

  const copyPrev = useMutation({
    mutationFn: async () => {
      const prev = await ado<Capacity>({ org, path: `${capacityPath(project, team, (previous as TeamIteration).id)}/capacities` })
      const out = [...rows]
      for (const p of prev.teamMembers ?? []) {
        const i = out.findIndex((r) => r.teamMember.id === p.teamMember.id)
        const acts = (p.activities ?? []).map((a) => ({ name: a.name, capacityPerDay: a.capacityPerDay }))
        if (i >= 0) out[i] = { ...out[i], activities: acts }
        else out.push({ teamMember: p.teamMember, activities: acts, daysOff: [] })
      }
      return out
    },
    onSuccess: (out) => {
      setMsg(null)
      setDraft(out)
    },
    onError: (e) => setMsg(errMsg(e))
  })

  const save = useMutation({
    mutationFn: async () => {
      const baseById = new Map(base.map((m) => [m.teamMember.id, m]))
      for (const m of draft ?? []) {
        const old = baseById.get(m.teamMember.id)
        if (old && norm([old]) === norm([m])) continue
        await ado({
          org,
          method: 'PATCH',
          path: `${capacityPath(project, team, sprint.id)}/capacities/${m.teamMember.id}`,
          body: {
            activities: m.activities.filter((a) => a.name || a.capacityPerDay).map((a) => ({ name: a.name || null, capacityPerDay: Number(a.capacityPerDay) || 0 })),
            daysOff: (m.daysOff ?? []).filter((d) => d.start && d.end)
          }
        })
      }
      if (draftOff !== null && normOff(draftOff) !== normOff(off.data ?? [])) {
        await ado({ org, method: 'PATCH', path: `${capacityPath(project, team, sprint.id)}/teamdaysoff`, body: { daysOff: draftOff.filter((d) => d.start && d.end) } })
      }
    },
    onSuccess: () => {
      setMsg(null)
      qc.invalidateQueries({ queryKey: [...wiKey(org, project), 'capacity', sprint.id] })
      qc.invalidateQueries({ queryKey: [...wiKey(org, project), 'teamdaysoff', sprint.id] })
    },
    onError: (e) => setMsg(errMsg(e))
  })

  if (cap.isLoading) return <Loading label="Carregando capacidade…" />
  if (cap.isError) return <ErrorBox error={cap.error} onRetry={() => cap.refetch()} />

  const teamOff = offRows.filter((d) => d.start && d.end)
  const totalPerDay = rows.reduce((s, m) => s + (m.activities ?? []).reduce((a, x) => a + (Number(x.capacityPerDay) || 0), 0), 0)
  const totalHours = rows.reduce((s, m) => s + memberHours(m, sprint, teamOff).total, 0)

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-wrap items-center gap-2 border-b border-border bg-surface px-4 py-2">
        <Popover
          trigger={({ toggle }) => (
            <Button size="sm" icon={<AdoIcon name="CalculatorAddition" size={14} />} onClick={toggle} disabled={missing.length === 0}>
              Adicionar usuário
            </Button>
          )}
          width={280}
        >
          {(close) =>
            missing.map((m) => (
              <MenuItem
                key={m.id}
                onClick={() => {
                  setDraft([...rows, blank(m)])
                  close()
                }}
              >
                <Person identity={{ id: m.id, displayName: m.displayName, uniqueName: m.uniqueName, imageUrl: m.imageUrl }} />
              </MenuItem>
            ))
          }
        </Popover>
        <Button size="sm" disabled={missing.length === 0} onClick={() => setDraft([...rows, ...missing.map(blank)])}>
          Adicionar os membros do time que faltam{missing.length > 0 ? ` (${missing.length})` : ''}
        </Button>
        <Button size="sm" disabled={!previous} loading={copyPrev.isPending} onClick={() => copyPrev.mutate()} title={previous ? `Copiar de ${previous.name}` : 'Não há sprint anterior'}>
          Copiar do sprint anterior
        </Button>
        <span className="flex-1" />
        {msg && <span className="text-[12px] text-fail-ink">{msg}</span>}
        <Button size="sm" disabled={!dirty} onClick={() => { setDraft(null); setDraftOff(null); setMsg(null) }}>
          Desfazer
        </Button>
        <Button size="sm" variant="primary" disabled={!dirty} loading={save.isPending} onClick={() => save.mutate()}>
          Salvar
        </Button>
      </div>
      <div className="min-h-0 flex-1 overflow-auto p-4">
        <div className="mb-3 flex flex-wrap gap-6 text-sm">
          <span>
            Capacidade total: <b className="narrow text-[15px]">{Math.round(totalPerDay * 10) / 10}h/dia</b>
          </span>
          <span>
            Capacidade até o fim do sprint: <b className="narrow text-[15px]">{Math.round(totalHours * 10) / 10}h</b>
          </span>
          <span>
            Dias de folga do time: <b className="narrow text-[15px]">{teamOff.length}</b>
          </span>
        </div>
        <section className="mb-4">
          <div className="text-sm font-semibold mb-1 border-b border-border pb-1">Folgas do time</div>
          <DaysOffEditor label="Folgas do time" value={offRows} onChange={setDraftOff} />
        </section>
        {rows.length === 0 ? (
          <Empty title="Sem membros com capacidade">Use "Adicionar usuário" ou "Adicionar os membros do time que faltam".</Empty>
        ) : (
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="border-b border-border colhead">
                <th className="h-8 px-3 text-left">Pessoa</th>
                <th className="h-8 px-3 text-left">Atividades (horas por dia)</th>
                <th className="h-8 px-3 text-left">Folgas</th>
                <th className="h-8 px-3 text-right">Capacidade</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((m) => (
                <tr key={m.teamMember.id} className="border-b border-border align-top">
                  <td className="px-3 py-2">
                    <Person identity={{ id: m.teamMember.id, displayName: m.teamMember.displayName, uniqueName: m.teamMember.uniqueName, imageUrl: m.teamMember.imageUrl }} />
                  </td>
                  <td className="px-3 py-2">
                    <div className="flex flex-col gap-1">
                      {(m.activities ?? []).map((a, i) => (
                        <div key={i} className="flex items-center gap-1">
                          <Select
                            value={a.name ?? ''}
                            aria-label={`Atividade de ${m.teamMember.displayName}`}
                            className="w-40"
                            onChange={(e) => patchRow(m.teamMember.id, (x) => ({ ...x, activities: x.activities.map((y, j) => (j === i ? { ...y, name: e.target.value } : y)) }))}
                          >
                            <option value="">Sem atividade</option>
                            {[...new Set([...ACTIVITIES, ...(a.name ? [a.name] : [])])].map((n) => (
                              <option key={n} value={n}>
                                {n}
                              </option>
                            ))}
                          </Select>
                          <Input
                            type="number"
                            min={0}
                            step="0.5"
                            value={a.capacityPerDay}
                            aria-label={`Horas por dia de ${m.teamMember.displayName}`}
                            className="w-20 text-right"
                            onChange={(e) => patchRow(m.teamMember.id, (x) => ({ ...x, activities: x.activities.map((y, j) => (j === i ? { ...y, capacityPerDay: e.target.value === '' ? 0 : Number(e.target.value) } : y)) }))}
                          />
                          <span className="text-[12px] text-muted">h/dia</span>
                          <IconButton title="Remover atividade" onClick={() => patchRow(m.teamMember.id, (x) => ({ ...x, activities: x.activities.filter((_, j) => j !== i) }))}>
                            <AdoIcon name="Delete" size={14} />
                          </IconButton>
                        </div>
                      ))}
                      <div>
                        <Button size="sm" variant="ghost" icon={<AdoIcon name="CalculatorAddition" size={14} />} onClick={() => patchRow(m.teamMember.id, (x) => ({ ...x, activities: [...(x.activities ?? []), { name: '', capacityPerDay: 0 }] }))}>
                          Adicionar atividade
                        </Button>
                      </div>
                    </div>
                  </td>
                  <td className="px-3 py-2">
                    <DaysOffEditor label={m.teamMember.displayName} value={m.daysOff ?? []} onChange={(v) => patchRow(m.teamMember.id, (x) => ({ ...x, daysOff: v }))} />
                  </td>
                  <td className="narrow px-3 py-2 text-right">{Math.round(memberHours(m, sprint, teamOff).total * 10) / 10}h</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}
