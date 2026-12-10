// Cabeçalho do sprint: seletor de time e de sprint com datas e dias restantes, minigráfico de burndown,
// "Novo sprint" e "Definir datas".
import { useEffect, useMemo, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { ado, seg, webUrl } from '@/lib/api'
import { Button, ExternalButton, Field, Input, Modal, Select } from '@/components/ui'
import { teamPath, wiKey, type TeamIteration } from '../lib'
import { Sparkline, useBurndown } from './Analytics'
import { daysRemaining, day, errMsg, iterationUrlPath, range, relOfPath, useIterationTree, useTeamDaysOff } from './common'

const GROUPS: { key: 'current' | 'future' | 'past'; label: string }[] = [
  { key: 'current', label: 'Atual' },
  { key: 'future', label: 'Futuras' },
  { key: 'past', label: 'Passadas' }
]

const toIso = (d: string) => (d ? `${d}T00:00:00Z` : undefined)

/** Novo sprint: cria o nó na árvore de iterações e o associa ao time. */
function NewSprintModal({ org, project, team, open, onClose, onCreated }: { org: string; project: string; team: string; open: boolean; onClose: () => void; onCreated: (id: string) => void }) {
  const tree = useIterationTree(org, project)
  const [name, setName] = useState('')
  const [start, setStart] = useState('')
  const [end, setEnd] = useState('')
  const [where, setWhere] = useState('0')
  const nodes = tree.data ?? []
  const create = useMutation({
    mutationFn: async () => {
      const parent = nodes[Number(where)] ?? nodes[0]
      const node = await ado<{ id: number; identifier: string; name: string }>({
        org,
        method: 'POST',
        path: iterationUrlPath(project, parent?.rel ?? []),
        body: { name: name.trim(), attributes: { startDate: toIso(start), finishDate: toIso(end) } }
      })
      // Associa a iteração ao time (ela passa a aparecer na lista de sprints do time)
      await ado({ org, method: 'POST', path: `${teamPath(project, team)}/_apis/work/teamsettings/iterations`, body: { id: node.identifier } })
      return node.identifier
    },
    onSuccess: (id) => {
      setName('')
      setStart('')
      setEnd('')
      onCreated(id)
      onClose()
    }
  })
  const invalid = name.trim() === '' || (start !== '' && end !== '' && end < start) || (start === '') !== (end === '')
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Novo sprint"
      footer={
        <>
          <Button onClick={onClose}>Cancelar</Button>
          <Button variant="primary" disabled={invalid} loading={create.isPending} onClick={() => create.mutate()}>
            Criar sprint
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <Field label="Nome">
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Sprint 12" autoFocus />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Início">
            <Input type="date" value={start} onChange={(e) => setStart(e.target.value)} />
          </Field>
          <Field label="Fim" hint={end !== '' && start !== '' && end < start ? 'O fim precisa ser depois do início.' : undefined}>
            <Input type="date" value={end} min={start} onChange={(e) => setEnd(e.target.value)} />
          </Field>
        </div>
        <Field label="Local na árvore de iterações">
          <Select value={where} onChange={(e) => setWhere(e.target.value)} className="w-full">
            {nodes.map((n, i) => (
              <option key={n.rel.join('/') || 'root'} value={i}>
                {'\u00a0\u00a0'.repeat(n.depth)}
                {n.depth === 0 ? `${n.name} (raiz)` : n.name}
              </option>
            ))}
          </Select>
        </Field>
        {create.isError && <div className="text-[12px] text-fail-ink">{errMsg(create.error)}</div>}
      </div>
    </Modal>
  )
}

/** Definir datas de um sprint que ainda não tem. */
function SetDatesModal({ org, project, sprint, open, onClose, onSaved }: { org: string; project: string; sprint: TeamIteration; open: boolean; onClose: () => void; onSaved: () => void }) {
  const [start, setStart] = useState('')
  const [end, setEnd] = useState('')
  useEffect(() => {
    setStart(day(sprint.attributes?.startDate))
    setEnd(day(sprint.attributes?.finishDate))
  }, [sprint.id, sprint.attributes?.startDate, sprint.attributes?.finishDate])
  const save = useMutation({
    mutationFn: () =>
      ado({
        org,
        method: 'PATCH',
        path: iterationUrlPath(project, relOfPath(sprint.path)),
        body: { name: sprint.name, attributes: { startDate: toIso(start), finishDate: toIso(end) } }
      }),
    onSuccess: () => {
      onSaved()
      onClose()
    }
  })
  const invalid = !start || !end || end < start
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Definir datas: ${sprint.name}`}
      footer={
        <>
          <Button onClick={onClose}>Cancelar</Button>
          <Button variant="primary" disabled={invalid} loading={save.isPending} onClick={() => save.mutate()}>
            Salvar datas
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-2 gap-3">
        <Field label="Início">
          <Input type="date" value={start} onChange={(e) => setStart(e.target.value)} />
        </Field>
        <Field label="Fim">
          <Input type="date" value={end} min={start} onChange={(e) => setEnd(e.target.value)} />
        </Field>
      </div>
      {save.isError && <div className="mt-2 text-[12px] text-fail-ink">{errMsg(save.error)}</div>}
    </Modal>
  )
}

export function SprintHeaderActions({
  org,
  project,
  team,
  teams,
  setTeam,
  iterations,
  sprint,
  onSelect,
  onChanged,
  taskTypes,
  requirementTypes
}: {
  org: string
  project: string
  team: string
  teams: { id: string; name: string }[]
  setTeam: (name: string) => void
  iterations: TeamIteration[]
  sprint: TeamIteration | undefined
  onSelect: (id: string) => void
  onChanged: () => void
  taskTypes: string[]
  requirementTypes: string[]
}) {
  const qc = useQueryClient()
  const [newOpen, setNewOpen] = useState(false)
  const [datesOpen, setDatesOpen] = useState(false)
  const off = useTeamDaysOff(org, project, team, sprint?.id)
  const left = daysRemaining(sprint, off.data)
  const burn = useBurndown(org, project, sprint, 'restante', taskTypes, requirementTypes)
  const spark = useMemo(() => (burn.data ? [...burn.data.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([, v]) => v) : []), [burn.data])
  const hasDates = !!day(sprint?.attributes?.startDate) && !!day(sprint?.attributes?.finishDate)
  const refresh = () => {
    qc.invalidateQueries({ queryKey: wiKey(org, project) })
    onChanged()
  }
  return (
    <div className="flex flex-wrap items-center justify-end gap-2">
      <Select value={team} onChange={(e) => setTeam(e.target.value)} className="w-44" aria-label="Time">
        {teams.map((t) => (
          <option key={t.id} value={t.name}>
            {t.name}
          </option>
        ))}
      </Select>
      <Select value={sprint?.id ?? ''} onChange={(e) => onSelect(e.target.value)} className="w-64" aria-label="Sprint" disabled={iterations.length === 0}>
        {iterations.length === 0 && <option value="">Nenhum sprint</option>}
        {GROUPS.map((g) => {
          const list = iterations.filter((i) => i.attributes?.timeFrame === g.key)
          if (!list.length) return null
          return (
            <optgroup key={g.key} label={g.label}>
              {list.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.name}
                  {i.attributes?.startDate ? ` (${range(i.attributes.startDate, i.attributes.finishDate)})` : ' (sem datas)'}
                </option>
              ))}
            </optgroup>
          )
        })}
      </Select>
      {sprint && hasDates && left !== null && (
        <span className="narrow text-[13px] text-muted">{left === 0 ? 'Sprint encerrado' : `${left} ${left === 1 ? 'dia restante' : 'dias restantes'}`}</span>
      )}
      {spark.length > 1 && <Sparkline values={spark} className="text-new-ink" />}
      {sprint && !hasDates && (
        <Button size="sm" onClick={() => setDatesOpen(true)}>
          Definir datas
        </Button>
      )}
      <Button size="sm" variant="primary" onClick={() => setNewOpen(true)}>
        Novo sprint
      </Button>
      <ExternalButton url={webUrl(org, `${seg(project)}/${seg(team)}/_sprints/taskboard/${seg(team)}/${seg(sprint?.name ?? '')}`)} />
      <NewSprintModal
        org={org}
        project={project}
        team={team}
        open={newOpen}
        onClose={() => setNewOpen(false)}
        onCreated={() => {
          refresh()
        }}
      />
      {sprint && <SetDatesModal org={org} project={project} sprint={sprint} open={datesOpen} onClose={() => setDatesOpen(false)} onSaved={refresh} />}
    </div>
  )
}
