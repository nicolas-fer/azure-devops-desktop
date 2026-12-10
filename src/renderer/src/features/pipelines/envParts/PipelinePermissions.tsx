// Permissões de pipeline de um recurso: _apis/pipelines/pipelinePermissions/{tipo}/{id}.
import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AdoIcon } from '@/components/AdoIcon'
import { Button, ErrorBox, IconButton, Loading, Section, Select, TimeAgo } from '@/components/ui'
import { ado, seg } from '@/lib/api'
import { useDefinitions } from '../queries'
import type { ResourceType } from './labels'

interface Permission {
  resource?: { id: string; type: string }
  allPipelines?: { authorized: boolean; authorizedOn?: string } | null
  pipelines?: { id: number; authorized: boolean; authorizedOn?: string; authorizedBy?: { displayName?: string } }[] | null
}

const AV = '7.1-preview.1'

export function PipelinePermissions({ org, project, resourceType, resourceId }: { org: string; project: string; resourceType: ResourceType; resourceId: string | number }) {
  const qc = useQueryClient()
  const key = [org, project, 'pipelinePermissions', resourceType, String(resourceId)]
  const path = `${seg(project)}/_apis/pipelines/pipelinepermissions/${resourceType}/${seg(String(resourceId))}`
  const perms = useQuery({ queryKey: key, enabled: !!org && !!project && !!resourceId, queryFn: () => ado<Permission>({ org, path, apiVersion: AV }) })
  const defs = useDefinitions(org, project)
  const [pick, setPick] = useState('')

  const patch = useMutation({
    mutationFn: (body: Permission) => ado<Permission>({ org, path, method: 'PATCH', body, apiVersion: AV }),
    onSuccess: (data) => {
      qc.setQueryData(key, data)
      qc.invalidateQueries({ queryKey: key })
    }
  })

  const all = !!perms.data?.allPipelines?.authorized
  const authorized = (perms.data?.pipelines ?? []).filter((p) => p.authorized)
  const names = new Map((defs.data ?? []).map((d) => [d.id, d.name]))
  const available = (defs.data ?? []).filter((d) => !authorized.some((p) => p.id === d.id))

  return (
    <div className="p-6">
      <Section title="Permissões de pipeline">
        {perms.isLoading && <Loading label="Carregando permissões…" />}
        {perms.isError && <ErrorBox error={perms.error} onRetry={() => perms.refetch()} />}
        {perms.data && (
          <div className="flex flex-col">
            <label className="flex items-center gap-2 border-b border-border px-3 py-2 text-sm">
              <input type="checkbox" checked={all} disabled={patch.isPending} onChange={(e) => patch.mutate({ allPipelines: { authorized: e.target.checked } })} />
              <span>Conceder acesso a todos os pipelines</span>
            </label>
            <div className="flex items-center gap-2 border-b border-border px-3 py-2">
              <Select className="w-72" value={pick} aria-label="Pipeline" onChange={(e) => setPick(e.target.value)}>
                <option value="">Escolha um pipeline…</option>
                {available.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </Select>
              <Button
                icon={<AdoIcon name="CalculatorAddition" size={14} />}
                disabled={!pick}
                loading={patch.isPending}
                onClick={() => {
                  patch.mutate({ pipelines: [{ id: Number(pick), authorized: true }] })
                  setPick('')
                }}
              >
                Autorizar
              </Button>
            </div>
            {authorized.length === 0 && <div className="px-3 py-4 text-muted">{all ? 'Todos os pipelines estão autorizados.' : 'Nenhum pipeline autorizado individualmente.'}</div>}
            <ul className="divide-y divide-border">
              {authorized.map((p) => (
                <li key={p.id} className="flex items-center gap-2 px-3 py-1.5">
                  <span className="min-w-0 flex-1 truncate font-medium">{names.get(p.id) ?? `Pipeline ${p.id}`}</span>
                  <span className="text-[12px] text-muted">
                    {p.authorizedBy?.displayName ? `${p.authorizedBy.displayName} · ` : ''}
                    <TimeAgo date={p.authorizedOn} />
                  </span>
                  <IconButton title="Revogar autorização" disabled={patch.isPending} onClick={() => patch.mutate({ pipelines: [{ id: p.id, authorized: false }] })}>
                    <AdoIcon name="Delete" size={14} />
                  </IconButton>
                </li>
              ))}
            </ul>
            {patch.isError && <ErrorBox className="mx-3 my-2" error={patch.error} />}
          </div>
        )}
      </Section>
    </div>
  )
}
