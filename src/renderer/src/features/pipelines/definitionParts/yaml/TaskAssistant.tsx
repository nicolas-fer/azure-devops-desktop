// Painel "Assistente de tasks": busca no catálogo da organização e insere o trecho da task no YAML.
import { useMemo, useState } from 'react'
import { ArrowLeft, X } from 'lucide-react'
import { Button, ErrorBox, Field, IconButton, Input, Loading, Select, Textarea } from '@/components/ui'
import { useScope } from '@/lib/context'
import { buildTaskSnippet, defaultOf, type TaskDefinition, type TaskInput } from './model'
import { useTaskCatalog } from './queries'

const versionValue = (t: TaskDefinition) => (t.version?.Major ?? 0) * 1e6 + (t.version?.Minor ?? 0) * 1e3 + (t.version?.Patch ?? 0)
const titleOf = (t: TaskDefinition) => t.friendlyName || t.name

/** Uma linha por task: a versão mais recente, sem obsoletas nem preview. */
function latestTasks(all: TaskDefinition[]): TaskDefinition[] {
  const best = new Map<string, TaskDefinition>()
  for (const t of all) {
    if (t.deprecated || t.preview) continue
    const key = t.id ?? t.name
    const cur = best.get(key)
    if (!cur || versionValue(t) > versionValue(cur)) best.set(key, t)
  }
  return [...best.values()].sort((a, b) => titleOf(a).localeCompare(titleOf(b), 'pt-BR'))
}

export function TaskAssistant({ onInsert, onClose }: { onInsert: (snippet: string) => void; onClose: () => void }) {
  const { org, project } = useScope()
  const catalog = useTaskCatalog(org, project)
  const [search, setSearch] = useState('')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [values, setValues] = useState<Record<string, string>>({})

  const tasks = useMemo(() => latestTasks(catalog.data ?? []), [catalog.data])
  const q = search.trim().toLowerCase()
  const filtered = q ? tasks.filter((t) => titleOf(t).toLowerCase().includes(q) || t.name.toLowerCase().includes(q)) : tasks
  const selected = tasks.find((t) => (t.id ?? t.name) === selectedId) ?? null
  const missing = (selected?.inputs ?? []).filter((i) => i.required && !(values[i.name] ?? '').trim())

  const choose = (t: TaskDefinition) => {
    setSelectedId(t.id ?? t.name)
    setValues(Object.fromEntries((t.inputs ?? []).map((i) => [i.name, defaultOf(i)])))
  }

  const renderInput = (input: TaskInput) => {
    const value = values[input.name] ?? defaultOf(input)
    const set = (v: string) => setValues((s) => ({ ...s, [input.name]: v }))
    const label = (input.label || input.name) + (input.required ? ' *' : '')
    const hint = input.helpMarkDown ? input.helpMarkDown.slice(0, 180) : undefined

    if (input.type === 'boolean') {
      return (
        <label key={input.name} className="flex flex-col gap-1" title={input.helpMarkDown}>
          <span className="flex items-center gap-2 text-[13px]">
            <input type="checkbox" className="size-4" checked={value === 'true'} onChange={(e) => set(e.target.checked ? 'true' : 'false')} />
            {label}
          </span>
          {hint && <span className="text-[11px] opacity-70">{hint}</span>}
        </label>
      )
    }
    const options = Object.entries(input.options ?? {})
    if ((input.type === 'pickList' || input.type === 'radio') && options.length) {
      return (
        <Field key={input.name} label={label} hint={hint}>
          <Select value={value} onChange={(e) => set(e.target.value)}>
            {options.map(([val, text]) => (
              <option key={val} value={val}>
                {text || val}
              </option>
            ))}
          </Select>
        </Field>
      )
    }
    if (input.type === 'multiLine') {
      return (
        <Field key={input.name} label={label} hint={hint}>
          <Textarea rows={4} value={value} onChange={(e) => set(e.target.value)} />
        </Field>
      )
    }
    return (
      <Field key={input.name} label={label} hint={hint}>
        <Input value={value} onChange={(e) => set(e.target.value)} />
      </Field>
    )
  }

  return (
    <aside className="flex w-[360px] shrink-0 flex-col border-l border-border bg-surface">
      <div className="flex items-center justify-between border-b border-border px-3 py-2">
        <span className="text-[13px] font-semibold text-fg">Assistente de tasks</span>
        <IconButton title="Fechar assistente" onClick={onClose}>
          <X className="size-3.5" />
        </IconButton>
      </div>

      {catalog.isLoading && <Loading label="Carregando tasks…" />}
      {catalog.isError && (
        <div className="p-3">
          <ErrorBox error={catalog.error} onRetry={() => catalog.refetch()} />
        </div>
      )}

      {!selected && catalog.data && (
        <div className="flex min-h-0 flex-1 flex-col gap-2 p-3">
          <Input placeholder="Buscar task" value={search} onChange={(e) => setSearch(e.target.value)} />
          <div className="min-h-0 flex-1 overflow-auto">
            {filtered.length === 0 && <p className="px-1 py-2 text-[12px] text-fg opacity-70">Nenhuma task encontrada.</p>}
            {filtered.map((t) => (
              <button
                key={t.id ?? t.name}
                type="button"
                onClick={() => choose(t)}
                className="flex w-full flex-col items-start gap-0.5 rounded-sm px-2 py-1.5 text-left hover:bg-border/40"
              >
                <span className="text-[13px] font-medium text-fg">{titleOf(t)}</span>
                <span className="text-[11px] text-fg opacity-70">
                  {t.name}@{t.version?.Major ?? 1}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {selected && (
        <div className="flex min-h-0 flex-1 flex-col gap-3 p-3">
          <Button size="sm" variant="ghost" icon={<ArrowLeft className="size-3.5" />} onClick={() => setSelectedId(null)} className="self-start">
            Voltar
          </Button>
          <div>
            <div className="text-[15px] font-semibold text-fg">{titleOf(selected)}</div>
            <div className="text-[11px] text-fg opacity-70">
              {selected.name}@{selected.version?.Major ?? 1}
            </div>
            {selected.description && <p className="mt-1 text-[12px] text-fg opacity-80">{selected.description}</p>}
          </div>
          <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-auto">
            {(selected.inputs ?? []).length === 0 && <p className="text-[12px] text-fg opacity-70">Esta task não tem inputs.</p>}
            {(selected.inputs ?? []).map(renderInput)}
          </div>
          {missing.length > 0 && (
            <p className="text-[12px] font-semibold text-fail-ink">Preencha os campos obrigatórios: {missing.map((i) => i.label || i.name).join(', ')}.</p>
          )}
          <Button variant="primary" disabled={missing.length > 0} onClick={() => onInsert(buildTaskSnippet(selected, values))}>
            Adicionar
          </Button>
        </div>
      )}
    </aside>
  )
}
