// Busca de pessoas e grupos pelo IdentityPicker (mesma API do seletor do portal).
import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { AdoIcon } from '@/components/AdoIcon'
import { Input } from '@/components/ui'
import { ado } from '@/lib/api'

export interface PickedIdentity {
  id: string
  displayName: string
  uniqueName?: string
  isGroup?: boolean
}

interface RawIdentity {
  localId?: string | null
  originId?: string
  entityId?: string
  displayName?: string
  signInAddress?: string
  mail?: string
  entityType?: string
}

async function searchIdentities(org: string, query: string): Promise<PickedIdentity[]> {
  const res = await ado<{ results?: { identities?: RawIdentity[] }[] }>({
    org,
    path: '_apis/IdentityPicker/Identities',
    method: 'POST',
    apiVersion: '7.1-preview.1',
    body: {
      query,
      identityTypes: ['user', 'group'],
      operationScopes: ['ims', 'source'],
      options: { MinResults: 5, MaxResults: 20 },
      properties: ['DisplayName', 'Mail', 'SignInAddress', 'EntityType']
    }
  })
  const seen = new Set<string>()
  const out: PickedIdentity[] = []
  for (const i of res.results?.[0]?.identities ?? []) {
    const id = i.localId ?? i.originId ?? i.entityId
    if (!id || !i.displayName || seen.has(id)) continue
    seen.add(id)
    out.push({ id, displayName: i.displayName, uniqueName: i.signInAddress || i.mail || undefined, isGroup: (i.entityType ?? '').toLowerCase() === 'group' })
  }
  return out
}

export function PeoplePicker({ org, onPick, exclude = [], placeholder = 'Buscar pessoa ou grupo' }: { org: string; onPick: (p: PickedIdentity) => void; exclude?: string[]; placeholder?: string }) {
  const [text, setText] = useState('')
  const [term, setTerm] = useState('')
  useEffect(() => {
    const t = setTimeout(() => setTerm(text.trim()), 300)
    return () => clearTimeout(t)
  }, [text])
  const found = useQuery({
    queryKey: [org, 'env-identities', term],
    enabled: term.length >= 2,
    staleTime: 60_000,
    queryFn: () => searchIdentities(org, term)
  })
  const list = (found.data ?? []).filter((p) => !exclude.includes(p.id))
  return (
    <div className="flex flex-col gap-1">
      <Input value={text} placeholder={placeholder} aria-label={placeholder} onChange={(e) => setText(e.target.value)} />
      {term.length >= 2 && (
        <div className="max-h-40 overflow-auto rounded-md bg-surface shadow-callout">
          {found.isLoading && <div className="px-2 py-1.5 text-[12px] text-muted">Buscando…</div>}
          {found.isError && <div className="px-2 py-1.5 text-[12px] text-fail-ink">Não foi possível buscar.</div>}
          {found.data && list.length === 0 && <div className="px-2 py-1.5 text-[12px] text-muted">Ninguém encontrado.</div>}
          {list.map((p) => (
            <button
              key={p.id}
              type="button"
              className="flex w-full items-center gap-2 px-2 py-1.5 text-left text-sm hover:bg-fill"
              onClick={() => {
                onPick(p)
                setText('')
                setTerm('')
              }}
            >
              {p.isGroup ? <AdoIcon name="People" size={14} className=" text-muted" /> : <AdoIcon name="Contact" size={14} className=" text-muted" />}
              <span className="min-w-0 flex-1 truncate">{p.displayName}</span>
              {p.uniqueName && <span className="truncate text-[12px] text-muted">{p.uniqueName}</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
