// Seletor de pessoas (IdentityPicker) e busca de work items, usados em campos, menções e links.
import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { AdoIcon } from '@/components/AdoIcon'
import { UserCheck } from 'lucide-react'
import { ado } from '@/lib/api'
import { Avatar, Input, Loading, Person, cx } from '@/components/ui'
import { fetchWorkItems, runWiql, idsOf, sq, type WorkItem } from '../lib'
import { DropMenuShell } from './popover'

export interface PickedIdentity {
  id: string
  displayName: string
  /** E-mail/UPN: é o que o ADO aceita em System.AssignedTo. */
  uniqueName: string
}

/** Busca de pessoas pelo IdentityPicker, a mesma API do seletor de pessoas do portal. */
export async function searchPeople(org: string, query: string): Promise<PickedIdentity[]> {
  const res = await ado<{
    results?: { identities?: { localId?: string | null; originId?: string; displayName?: string; signInAddress?: string; mail?: string; entityId?: string }[] }[]
  }>({
    org,
    path: '_apis/IdentityPicker/Identities',
    method: 'POST',
    apiVersion: '7.1-preview.1',
    body: {
      query,
      identityTypes: ['user'],
      operationScopes: ['ims', 'source'],
      options: { MinResults: 5, MaxResults: 20 },
      properties: ['DisplayName', 'Mail', 'SignInAddress']
    }
  })
  const seen = new Set<string>()
  const out: PickedIdentity[] = []
  for (const i of res.results?.[0]?.identities ?? []) {
    const uniqueName = i.signInAddress || i.mail || ''
    if (!i.displayName || !uniqueName || seen.has(uniqueName.toLowerCase())) continue
    seen.add(uniqueName.toLowerCase())
    out.push({ id: i.localId ?? i.originId ?? i.entityId ?? uniqueName, displayName: i.displayName, uniqueName })
  }
  return out
}

export function useDebounced(text: string, ms = 300) {
  const [v, setV] = useState(text)
  useEffect(() => {
    const t = setTimeout(() => setV(text), ms)
    return () => clearTimeout(t)
  }, [text, ms])
  return v
}

export function usePeopleSearch(org: string, text: string) {
  const term = useDebounced(text.trim())
  return useQuery({
    queryKey: [org, 'wi-people', term],
    enabled: term.length >= 2,
    staleTime: 60_000,
    queryFn: () => searchPeople(org, term)
  })
}

/** Busca work items por ID ou por trecho do título. */
export async function searchWorkItems(org: string, project: string, text: string, top = 10): Promise<WorkItem[]> {
  const t = text.trim().replace(/^#/, '')
  if (!t) return []
  const cond = /^\d+$/.test(t) ? '[System.Id] = ' + t + " OR [System.Title] CONTAINS '" + sq(t) + "'" : "[System.Title] CONTAINS '" + sq(t) + "'"
  const r = await runWiql(org, project, 'SELECT [System.Id] FROM WorkItems WHERE [System.TeamProject] = @project AND (' + cond + ') ORDER BY [System.ChangedDate] DESC', top)
  return fetchWorkItems(org, project, idsOf(r).slice(0, top), ['System.Id', 'System.Title', 'System.WorkItemType', 'System.State'])
}

export function useWorkItemSearch(org: string, project: string, text: string) {
  const term = useDebounced(text.trim())
  return useQuery({
    queryKey: [org, project, 'wi', 'search', term],
    enabled: term.length >= 1,
    staleTime: 30_000,
    queryFn: () => searchWorkItems(org, project, term)
  })
}

/** Lista de resultados de pessoas (reutilizada no seletor e nas menções). */
export function PeopleResults({ org, text, onPick }: { org: string; text: string; onPick: (p: PickedIdentity) => void }) {
  const found = usePeopleSearch(org, text)
  if (text.trim().length < 2) return <div className="px-2 py-1 text-[12px] text-muted">Digite ao menos 2 letras</div>
  if (found.isLoading) return <Loading label="Buscando…" />
  if (found.isError) return <div className="px-2 py-1 text-[12px] text-fail-ink">Busca indisponível.</div>
  if (!found.data?.length) return <div className="px-2 py-1 text-[12px] text-muted">Ninguém encontrado</div>
  return (
    <>
      {found.data.map((i) => (
        <button key={i.uniqueName} type="button" className="flex items-center gap-2 px-2 py-1 text-left hover:bg-fill" onMouseDown={(e) => e.preventDefault()} onClick={() => onPick(i)}>
          <Avatar name={i.displayName} size={20} />
          <span className="flex min-w-0 flex-col">
            <span className="truncate text-[12.5px]">{i.displayName}</span>
            <span className="truncate text-[12px] text-muted">{i.uniqueName}</span>
          </span>
        </button>
      ))}
    </>
  )
}

/** Campo de pessoa: botão com a pessoa atual; abre busca com sugestão "Atribuir a mim". */
export function PeoplePicker({
  org,
  value,
  onPick,
  readOnly,
  me,
  placeholder = 'Não atribuído',
  className
}: {
  org: string
  value: { displayName: string; uniqueName?: string } | null
  onPick: (uniqueName: string | null) => void
  readOnly?: boolean
  me?: { displayName: string; uniqueName: string } | null
  placeholder?: string
  className?: string
}) {
  const [text, setText] = useState('')
  return (
    <DropMenuShell
      className={className}
      disabled={readOnly}
      trigger={
        <span className={cx('flex min-w-0 items-center gap-1.5', !value && 'text-muted')}>
          {value ? <Person identity={{ id: '', displayName: value.displayName, uniqueName: value.uniqueName }} /> : placeholder}
        </span>
      }
      onOpenChange={(o) => !o && setText('')}
    >
      {(close) => (
        <div className="flex w-72 flex-col gap-1 p-2">
          <Input autoFocus value={text} placeholder="Buscar pessoa…" aria-label="Buscar pessoa" onChange={(e) => setText(e.target.value)} />
          <div className="flex max-h-56 flex-col overflow-auto">
            {!text && me && (
              <button type="button" className="flex items-center gap-2 px-2 py-1 text-left hover:bg-fill" onClick={() => (onPick(me.uniqueName || me.displayName), close())}>
                <UserCheck className="size-4 text-link" />
                <span className="text-[12.5px]">{me.displayName} (eu)</span>
              </button>
            )}
            {!text && value && (
              <button type="button" className="flex items-center gap-2 px-2 py-1 text-left text-muted hover:bg-fill" onClick={() => (onPick(null), close())}>
                <AdoIcon name="Cancel" className="size-4" />
                <span className="text-[12.5px]">Remover atribuição</span>
              </button>
            )}
            {text && (
              <PeopleResults
                org={org}
                text={text}
                onPick={(p) => {
                  onPick(p.uniqueName)
                  close()
                }}
              />
            )}
          </div>
        </div>
      )}
    </DropMenuShell>
  )
}