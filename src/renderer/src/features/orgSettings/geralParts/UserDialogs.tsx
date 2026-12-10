import { useMemo, useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { ado, type Project } from '@/lib/api'
import { Button, Empty, ErrorBox, Field, Input, Modal, Select } from '@/components/ui'
import { ConfirmTyped, errMsg } from '../../projectSettings/shared'
import { LEVELS, PROJECT_GROUPS, levelLabel, projectGroupLabel } from './levels'
import { CheckLine } from './RowMenu'
import { projectEntitlement, userPatch, type ProjectEntitlement, type UserEntitlement } from './usersApi'

export function AccessLevelModal({ org, user, onDone, onClose }: { org: string; user: UserEntitlement; onDone: () => void; onClose: () => void }) {
  const [level, setLevel] = useState(user.accessLevel?.accountLicenseType ?? 'express')
  const [error, setError] = useState<string | null>(null)
  const save = useMutation({
    mutationFn: () => userPatch(org, user.id, [{ op: 'replace', path: '/accessLevel', value: { accountLicenseType: level, licensingSource: 'account' } }]),
    onSuccess: onDone,
    onError: (reason) => setError(errMsg(reason))
  })
  return (
    <Modal
      open
      onClose={() => !save.isPending && onClose()}
      title="Alterar nível de acesso"
      width={420}
      footer={
        <>
          <Button onClick={onClose} disabled={save.isPending}>
            Cancelar
          </Button>
          <Button variant="primary" onClick={() => save.mutate()} loading={save.isPending} disabled={level === (user.accessLevel?.accountLicenseType ?? '')}>
            Confirmar alteração
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <div className="text-sm">
          Usuário: <b>{user.user?.displayName}</b>
        </div>
        <Field label="Novo nível">
          <Select value={level} onChange={(event) => setLevel(event.target.value)} aria-label="Nível de acesso">
            {LEVELS.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </Select>
        </Field>
        {error && <ErrorBox error={error} className="mx-0 my-0" />}
      </div>
    </Modal>
  )
}

export function RemoveUser({ org, user, onDone, onClose }: { org: string; user: UserEntitlement; onDone: () => void; onClose: () => void }) {
  const [error, setError] = useState<string | null>(null)
  const remove = useMutation({
    mutationFn: () => ado({ org, host: 'vsaex', method: 'DELETE', path: `_apis/userentitlements/${encodeURIComponent(user.id)}`, apiVersion: '7.1-preview.3' }),
    onSuccess: onDone,
    onError: (reason) => setError(errMsg(reason))
  })
  const name = user.user?.displayName ?? ''
  return (
    <ConfirmTyped open title="Remover da organização" expected={name} confirmLabel="Remover da organização" busy={remove.isPending} error={error} onConfirm={() => remove.mutate()} onClose={onClose}>
      <b>{name}</b> perde o acesso à organização e às licenças atribuídas.
    </ConfirmTyped>
  )
}

export function ManageUserModal({
  org,
  user,
  projects,
  onDone,
  onClose
}: {
  org: string
  user: UserEntitlement
  projects: Project[]
  onDone: () => void
  onClose: () => void
}) {
  const initial = user.projectEntitlements ?? []
  const [rows, setRows] = useState<ProjectEntitlement[]>(initial)
  const [projectId, setProjectId] = useState(projects[0]?.id ?? '')
  const [groupType, setGroupType] = useState('projectContributor')
  const [error, setError] = useState<string | null>(null)
  const save = useMutation({
    mutationFn: () => userPatch(org, user.id, [{ op: 'replace', path: '/projectEntitlements', value: rows }]),
    onSuccess: onDone,
    onError: (reason) => setError(errMsg(reason))
  })
  const add = () => {
    const project = projects.find((item) => item.id === projectId)
    if (!project) return
    if (rows.some((row) => row.projectRef?.id === project.id && row.group?.groupType === groupType)) return
    setRows([...rows, projectEntitlement(project, groupType)])
  }
  return (
    <Modal
      open
      onClose={() => !save.isPending && onClose()}
      title="Gerenciar usuário"
      width={560}
      footer={
        <>
          <Button onClick={onClose} disabled={save.isPending}>
            Cancelar
          </Button>
          <Button variant="primary" loading={save.isPending} onClick={() => save.mutate()}>
            Salvar
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <div className="text-sm">
          Projetos e grupos de <b>{user.user?.displayName}</b>
        </div>
        {rows.length === 0 ? (
          <Empty title="Nenhum projeto atribuído" />
        ) : (
          <ul className="flex flex-col gap-1 text-sm">
            {rows.map((row, index) => (
              <li key={`${row.projectRef?.id}-${row.group?.groupType}-${index}`} className="flex items-center gap-2">
                <span className="flex-1">
                  {row.projectRef?.name ?? 'Projeto'} · {projectGroupLabel(row.group?.groupType)}
                  {row.assignmentSource === 'groupRule' ? <span className="text-muted"> (regra de grupo)</span> : null}
                </span>
                <Button size="sm" onClick={() => setRows(rows.filter((_, item) => item !== index))}>
                  Remover
                </Button>
              </li>
            ))}
          </ul>
        )}
        <div className="flex flex-wrap items-end gap-2">
          <Field label="Projeto" className="min-w-40 flex-1">
            <Select value={projectId} onChange={(event) => setProjectId(event.target.value)} aria-label="Projeto">
              {projects.map((project) => (
                <option key={project.id} value={project.id}>
                  {project.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Grupo" className="min-w-40 flex-1">
            <Select value={groupType} onChange={(event) => setGroupType(event.target.value)} aria-label="Grupo do projeto">
              {PROJECT_GROUPS.map((group) => (
                <option key={group.value} value={group.value}>
                  {group.label}
                </option>
              ))}
            </Select>
          </Field>
          <Button onClick={add} disabled={!projectId}>
            Adicionar
          </Button>
        </div>
        {error && <ErrorBox error={error} className="mx-0 my-0" />}
      </div>
    </Modal>
  )
}

export function AddUsersModal({ org, projects, onDone, onClose }: { org: string; projects: Project[]; onDone: () => void; onClose: () => void }) {
  const [emails, setEmails] = useState('')
  const [level, setLevel] = useState('express')
  const [projectId, setProjectId] = useState('')
  const [groupType, setGroupType] = useState('projectContributor')
  const [sendInvite, setSendInvite] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const list = useMemo(
    () =>
      emails
        .split(/[\s,;]+/)
        .map((item) => item.trim())
        .filter(Boolean),
    [emails]
  )
  const save = useMutation({
    mutationFn: async () => {
      const project = projects.find((item) => item.id === projectId)
      const userEntitlements = list.map((mail) => ({
        accessLevel: { accountLicenseType: level, licensingSource: 'account' },
        user: { principalName: mail, subjectKind: 'user' },
        projectEntitlements: project ? [projectEntitlement(project, groupType)] : []
      }))
      return ado({
        org,
        host: 'vsaex',
        method: 'POST',
        path: '_apis/userentitlementsbatch',
        apiVersion: '7.1-preview.3',
        query: { doNotSendInvite: !sendInvite },
        body: { userEntitlements }
      })
    },
    onSuccess: onDone,
    onError: (reason) => setError(errMsg(reason))
  })
  return (
    <Modal
      open
      onClose={() => !save.isPending && onClose()}
      title="Adicionar usuários"
      width={520}
      footer={
        <>
          <Button onClick={onClose} disabled={save.isPending}>
            Cancelar
          </Button>
          <Button variant="primary" loading={save.isPending} disabled={list.length === 0} onClick={() => save.mutate()}>
            Adicionar
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <Field label="E-mails" hint="Separe por vírgula, espaço ou linha.">
          <textarea value={emails} onChange={(event) => setEmails(event.target.value)} rows={4} className="w-full rounded-sm border border-field-border bg-field px-2 py-1 text-sm" aria-label="E-mails dos usuários" />
        </Field>
        <Field label="Nível de acesso">
          <Select value={level} onChange={(event) => setLevel(event.target.value)} aria-label="Nível de acesso">
            {LEVELS.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Projeto" hint="Opcional.">
          <Select value={projectId} onChange={(event) => setProjectId(event.target.value)} aria-label="Projeto">
            <option value="">Nenhum</option>
            {projects.map((project) => (
              <option key={project.id} value={project.id}>
                {project.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Grupo">
          <Select value={groupType} onChange={(event) => setGroupType(event.target.value)} disabled={!projectId} aria-label="Grupo do projeto">
            {PROJECT_GROUPS.map((group) => (
              <option key={group.value} value={group.value}>
                {group.label}
              </option>
            ))}
          </Select>
        </Field>
        <CheckLine checked={sendInvite} onChange={setSendInvite}>
          Enviar convite
        </CheckLine>
        <div className="text-sm text-muted">{list.length === 1 ? '1 usuário' : `${list.length} usuários`} · {levelLabel(level)}</div>
        {error && <ErrorBox error={error} className="mx-0 my-0" />}
      </div>
    </Modal>
  )
}
