// Painel "Detalhes do trabalho": capacidade contra trabalho restante, para o time, por atividade e por pessoa.
import { useMemo } from 'react'
import type { TeamIteration, WorkItem } from '../lib'
import { ACTIVITY, memberHours, personOf, remainingOf, sumBy, type Capacity, type DayOff } from './common'

const r1 = (n: number) => Math.round(n * 10) / 10

function Bar({ label, remaining, capacity }: { label: string; remaining: number; capacity: number }) {
  const over = remaining > capacity
  const max = Math.max(remaining, capacity, 1)
  return (
    <li className="flex flex-col gap-1" data-over={over || undefined}>
      <div className="flex items-baseline justify-between gap-2 text-[12px]">
        <span className="truncate">{label}</span>
        <span className={`narrow shrink-0 font-semibold ${over ? 'text-fail-ink' : ''}`}>
          {r1(remaining)}h / {r1(capacity)}h
        </span>
      </div>
      <div className="relative h-2 rounded-sm bg-surface-2">
        <div className={`h-2 rounded-sm ${over ? 'bg-zone-fail' : 'bg-zone-new'}`} style={{ width: `${(remaining / max) * 100}%` }} />
        {over && <div className="absolute top-[-2px] h-3 w-0.5 bg-fg" style={{ left: `${(capacity / max) * 100}%` }} title="Limite da capacidade" />}
      </div>
    </li>
  )
}

export function WorkDetails({ tasks, capacity, teamOff, sprint }: { tasks: WorkItem[]; capacity?: Capacity; teamOff: DayOff[]; sprint: TeamIteration }) {
  const data = useMemo(() => {
    const members = (capacity?.teamMembers ?? []).map((m) => ({ name: m.teamMember.displayName, ...memberHours(m, sprint, teamOff) }))
    const capByAct = new Map<string, number>()
    for (const m of members) for (const [a, h] of Object.entries(m.byActivity)) capByAct.set(a, (capByAct.get(a) ?? 0) + h)
    const remByAct = sumBy(tasks, (w) => String(w.fields[ACTIVITY] ?? '') || 'Sem atividade', remainingOf)
    const remByPerson = sumBy(tasks, (w) => personOf(w) || 'Não atribuído', remainingOf)
    const capByPerson = new Map(members.map((m) => [m.name, m.total] as const))
    const keys = (a: Map<string, number>, b: Map<string, number>) => [...new Set([...a.keys(), ...b.keys()])]
    return {
      remaining: tasks.reduce((s, w) => s + remainingOf(w), 0),
      capacity: members.reduce((s, m) => s + m.total, 0),
      acts: keys(remByAct, capByAct).map((k) => ({ k, rem: remByAct.get(k) ?? 0, cap: capByAct.get(k) ?? 0 })),
      people: keys(remByPerson, capByPerson).map((k) => ({ k, rem: remByPerson.get(k) ?? 0, cap: capByPerson.get(k) ?? 0 }))
    }
  }, [tasks, capacity, teamOff, sprint])
  return (
    <aside className="flex w-72 shrink-0 flex-col gap-4 overflow-auto border-l border-border bg-surface p-3" aria-label="Detalhes do trabalho">
      <h3 className="text-base font-semibold border-b border-border pb-1">Detalhes do trabalho</h3>
      <section>
        <div className="text-sm font-semibold mb-2">Time</div>
        <ul className="flex flex-col gap-2">
          <Bar label="Capacidade do time" remaining={data.remaining} capacity={data.capacity} />
        </ul>
      </section>
      <section>
        <div className="text-sm font-semibold mb-2">Por atividade</div>
        <ul className="flex flex-col gap-2">
          {data.acts.length === 0 && <li className="text-[12px] text-muted">Sem dados.</li>}
          {data.acts.map((a) => (
            <Bar key={a.k} label={a.k} remaining={a.rem} capacity={a.cap} />
          ))}
        </ul>
      </section>
      <section>
        <div className="text-sm font-semibold mb-2">Por pessoa</div>
        <ul className="flex flex-col gap-2">
          {data.people.length === 0 && <li className="text-[12px] text-muted">Sem dados.</li>}
          {data.people.map((a) => (
            <Bar key={a.k} label={a.k} remaining={a.rem} capacity={a.cap} />
          ))}
        </ul>
      </section>
      {!capacity && <p className="text-[12px] text-muted">Capacidade indisponível; defina na aba Capacidade.</p>}
    </aside>
  )
}
