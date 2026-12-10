// Segurança por papéis (_apis/securityroles) de environment, grupo de variáveis ou secure file.
import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AdoIcon } from '@/components/AdoIcon'
import { Button, ErrorBox, IconButton, Loading, Modal, Select } from '@/components/ui'
import { ado, adoList, seg } from '@/lib/api'
import { useProject } from '@/lib/context'
import { PeoplePicker } from './PeoplePicker'
import type { ResourceType } from './labels'

interface Assignment {
  identity: { id: string; displayName: string; uniqueName?: string }
  role: { name: string; displayName?: string }
  access?: string
}
interface RoleDef {
  name: string
  displayName?: string
}

const AV = '7.1-preview.1'
const FALLBACK_ROLES: RoleDef[] = [
  { name: 'Reader', displayName: 'Leitor' },
  { name: 'User', displayName: 'Usuário' },
  { name: 'Creator', displayName: 'Criador' },
  { name: 'Administrator', displayName: 'Administrador' }
]
const ROLE_PT: Record<string, string> = { Reader: 'Leitor', User: 'Usuário', Creator: 'Criador', Administrator: 'Administrador' }

/** Escopo e id do recurso na API de papéis, como o portal usa. */
function scopeOf(type: ResourceType, projectId: string, id: string | number) {
  if (type === 'environment') return { scope: 'distributedtask.environmentreferencerole', resource: `${projectId}_${id}` }
  if (type === 'variablegroup') return { scope: 'distributedtask.variablegroup', resource: `${projectId}$${id}` }
  return { scope: 'distributedtask.library', resource: `${projectId}$${id}` }
}

export function SecurityModal({ org, project, resourceType, resourceId, title, onClose }: { org: string; project: string; resourceType: ResourceType; resourceId: string | number; title: string; onClose: () => void }) {
  const qc = useQueryClient()
  const proj = useProject(org, project)
  const projectId = proj.data?.id
  const { scope, resource } = scopeOf(resourceType, projectId ?? '', resourceId)
  const base = `_apis/securityroles/scopes/${seg(scope)}`
  const key = [org, 'securityroles', scope, resource]
  const [role, setRole] = useState('User')

  const roles = useQuery({
    queryKey: [org, 'securityroles', scope, 'defs'],
    queryFn: () => adoList<RoleDef>({ org, path: `${base}/roledefinitions`, apiVersion: AV }).catch(() => FALLBACK_ROLES)
  })
  const list = useQuery({
    queryKey: key,
    enabled: !!projectId,
    queryFn: () => adoList<Assignment>({ org, path: `${base}/roleassignments/resources/${seg(resource)}`, apiVersion: AV })
  })
  const defs = roles.data && roles.data.length ? roles.data : FALLBACK_ROLES
  const label = (r: RoleDef) => ROLE_PT[r.name] ?? r.displayName ?? r.name

  const refresh = () => qc.invalidateQueries({ queryKey: key })
  const assign = useMutation({
    mutationFn: (v: { userId: string; roleName: string }) =>
      ado({ org, path: `${base}/roleassignments/resources/${seg(resource)}`, method: 'PUT', body: [v], apiVersion: AV }),
    onSuccess: refresh
  })
  const remove = useMutation({
    mutationFn: (identityId: string) => ado({ org, path: `${base}/roleassignments/resources/${seg(resource)}/${seg(identityId)}`, method: 'DELETE', apiVersion: AV }),
    onSuccess: refresh
  })

  return (
    <Modal open onClose={onClose} title={`Segurança · ${title}`} width={640} footer={<Button onClick={onClose}>Fechar</Button>}>
      <div className="flex flex-col gap-3">
        <div className="grid grid-cols-[1fr_160px] items-start gap-2">
          <PeoplePicker org={org} exclude={(list.data ?? []).map((a) => a.identity.id)} placeholder="Adicionar usuário ou grupo" onPick={(p) => assign.mutate({ userId: p.id, roleName: role })} />
          <Select className="w-full" aria-label="Papel para novos usuários" value={role} onChange={(e) => setRole(e.target.value)}>
            {defs.map((r) => (
              <option key={r.name} value={r.name}>
                {label(r)}
              </option>
            ))}
          </Select>
        </div>
        {(proj.isLoading || list.isLoading) && <Loading label="Carregando papéis…" />}
        {list.isError && <ErrorBox className="mx-0" error={list.error} onRetry={() => list.refetch()} />}
        {list.data && list.data.length === 0 && <div className="text-muted">Nenhum papel atribuído.</div>}
        {list.data && list.data.length > 0 && (
          <ul className="divide-y divide-border rounded-md bg-surface-2">
            {list.data.map((a) => (
              <li key={a.identity.id} className="flex items-center gap-2 px-3 py-1.5">
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium">{a.identity.displayName}</div>
                  {a.identity.uniqueName && <div className="truncate text-[12px] text-muted">{a.identity.uniqueName}</div>}
                </div>
                <Select className="w-40" aria-label={`Papel de ${a.identity.displayName}`} value={a.role.name} disabled={assign.isPending || a.access === 'inherited'} onChange={(e) => assign.mutate({ userId: a.identity.id, roleName: e.target.value })}>
                  {defs.map((r) => (
                    <option key={r.name} value={r.name}>
                      {label(r)}
                    </option>
                  ))}
                </Select>
                <IconButton title="Remover papel" disabled={remove.isPending || a.access === 'inherited'} onClick={() => remove.mutate(a.identity.id)}>
                  <AdoIcon name="Delete" size={14} />
                </IconButton>
              </li>
            ))}
          </ul>
        )}
        {(assign.isError || remove.isError) && <ErrorBox className="mx-0" error={assign.error ?? remove.error} />}
      </div>
    </Modal>
  )
}
