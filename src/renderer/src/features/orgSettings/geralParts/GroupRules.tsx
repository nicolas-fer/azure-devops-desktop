import { useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { AdoIcon } from '@/components/AdoIcon'
import { ado, seg, type Project } from '@/lib/api'
import { Button, Empty, ErrorBox, Field, Input, Loading, Modal, Section, Select, Table } from '@/components/ui'
import { ConfirmTyped, errMsg } from '../../projectSettings/shared'
import { LEVELS, PROJECT_GROUPS, levelLabel, projectGroupLabel } from './levels'
import { RowMenu } from './RowMenu'
import { fetchGroupRules, projectEntitlement, searchGroups, type GroupEntitlement, type IdentityHit, type ProjectEntitlement } from './usersApi'

export function GroupRules({ org, projects }: { org: string; projects: Project[] }) {
  const rules = useQuery({
    queryKey: ['os', org, 'group-rules'],
    enabled: !!org,
    queryFn: () => fetchGroupRules(org)
  })
  const [editing, setEditing] = useState<GroupEntitlement | 'new' | null>(null)
  const [removing, setRemoving] = useState<GroupEntitlement | null>(null)

  return (
    <div className="flex flex-col gap-4">
      <div className="flex justify-end">
        <Button variant="primary" icon={<AdoIcon name="CalculatorAddition" size={14} />} onClick={() => setEditing('new')}>
          Adicionar regra
        </Button>
      </div>
      {rules.isLoading && <Loading label="Carregando regras…" />}
      {rules.isError && <ErrorBox error={rules.error} onRetry={() => rules.refetch()} />}
      {rules.data &&
        (rules.data.length === 0 ? (
          <Empty title="Nenhuma regra de grupo" />
        ) : (
          <Section title="Regras de grupo">
            <Table
              persistKey="orgSettings.groupRules"
              rows={rules.data}
              rowKey={(rule) => rule.id}
              columns={[
                {
                  key: 'group',
                  header: 'Grupo',
                  render: (rule) => <span className="font-semibold">{rule.group?.displayName ?? '—'}</span>,
                  sortValue: (rule) => rule.group?.displayName
                },
                {
                  key: 'level',
                  header: 'Nível de acesso',
                  render: (rule) => levelLabel(rule.licenseRule?.accountLicenseType)
                },
                {
                  key: 'projects',
                  header: 'Projetos',
                  render: (rule) => (
                    <span className="text-muted">
                      {(rule.projectEntitlements ?? []).map((item) => item.projectRef?.name).filter(Boolean).join(', ') || '—'}
                    </span>
                  )
                },
                {
                  key: 'act',
                  header: '',
                  align: 'right',
                  width: 48,
                  render: (rule) => (
                    <RowMenu
                      title={`Ações de ${rule.group?.displayName ?? 'regra'}`}
                      items={[
                        { key: 'edit', label: 'Editar', onSelect: () => setEditing(rule) },
                        { key: 'delete', label: 'Remover', danger: true, onSelect: () => setRemoving(rule) }
                      ]}
                    />
                  )
                }
              ]}
            />
          </Section>
        ))}
      {editing && (
        <RuleModal
          org={org}
          projects={projects}
          rule={editing === 'new' ? null : editing}
          onDone={() => {
            setEditing(null)
            rules.refetch()
          }}
          onClose={() => setEditing(null)}
        />
      )}
      {removing && (
        <RemoveRule
          org={org}
          rule={removing}
          onDone={() => {
            setRemoving(null)
            rules.refetch()
          }}
          onClose={() => setRemoving(null)}
        />
      )}
    </div>
  )
}

function RuleModal({
  org,
  projects,
  rule,
  onDone,
  onClose
}: {
  org: string
  projects: Project[]
  rule: GroupEntitlement | null
  onDone: () => void
  onClose: () => void
}) {
  const [query, setQuery] = useState('')
  const [picked, setPicked] = useState<IdentityHit | null>(null)
  const [level, setLevel] = useState(rule?.licenseRule?.accountLicenseType ?? 'express')
  const [rows, setRows] = useState<ProjectEntitlement[]>(rule?.projectEntitlements ?? [])
  const [projectId, setProjectId] = useState(projects[0]?.id ?? '')
  const [groupType, setGroupType] = useState('projectContributor')
  const [error, setError] = useState<string | null>(null)
  const hits = useQuery({
    queryKey: ['os', org, 'group-search', query],
    enabled: !rule && query.trim().length >= 2,
    queryFn: () => searchGroups(org, query.trim())
  })
  const save = useMutation({
    mutationFn: async () => {
      const licenseRule = { accountLicenseType: level, licensingSource: 'account' }
      if (!rule) {
        if (!picked) throw new Error('Escolha um grupo.')
        return ado({
          org,
          host: 'vsaex',
          method: 'POST',
          path: '_apis/groupentitlements',
          apiVersion: '7.1-preview.1',
          body: {
            group: { displayName: picked.providerDisplayName, originId: picked.id, subjectKind: 'group' },
            licenseRule,
            projectEntitlements: rows
          }
        })
      }
      return ado({
        org,
        host: 'vsaex',
        method: 'PATCH',
        path: `_apis/groupentitlements/${seg(rule.id)}`,
        apiVersion: '7.1-preview.1',
        contentType: 'application/json-patch+json',
        body: [
          { op: 'replace', path: '/licenseRule', value: licenseRule },
          { op: 'replace', path: '/projectEntitlements', value: rows }
        ]
      })
    },
    onSuccess: onDone,
    onError: (reason) => setError(errMsg(reason))
  })
  const addProject = () => {
    const project = projects.find((item) => item.id === projectId)
    if (!project) return
    setRows([...rows, projectEntitlement(project, groupType)])
  }
  return (
    <Modal
      open
      onClose={() => !save.isPending && onClose()}
      title={rule ? 'Editar regra de grupo' : 'Adicionar regra de grupo'}
      width={560}
      footer={
        <>
          <Button onClick={onClose} disabled={save.isPending}>
            Cancelar
          </Button>
          <Button variant="primary" loading={save.isPending} disabled={!rule && !picked} onClick={() => save.mutate()}>
            Salvar
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        {rule ? (
          <div className="text-sm">
            Grupo: <b>{rule.group?.displayName}</b>
          </div>
        ) : (
          <Field label="Grupo" hint="Digite ao menos 2 letras.">
            <Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Buscar grupo" aria-label="Buscar grupo" />
            {picked && <div className="text-sm">Selecionado: {picked.providerDisplayName}</div>}
            {hits.data && hits.data.length > 0 && (
              <ul className="max-h-36 overflow-auto rounded-md bg-surface shadow-callout">
                {hits.data.slice(0, 12).map((hit) => (
                  <li key={hit.id}>
                    <button type="button" className="w-full px-2 py-1 text-left text-sm hover:bg-row-hover" onClick={() => setPicked(hit)}>
                      {hit.providerDisplayName}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Field>
        )}
        <Field label="Nível de acesso">
          <Select value={level} onChange={(event) => setLevel(event.target.value)} aria-label="Nível de acesso da regra">
            {LEVELS.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </Select>
        </Field>
        <div className="text-sm">{rows.map((row) => `${row.projectRef?.name ?? 'Projeto'} (${projectGroupLabel(row.group?.groupType)})`).join(', ') || 'Nenhum projeto'}</div>
        <div className="flex flex-wrap items-end gap-2">
          <Field label="Projeto" className="min-w-36 flex-1">
            <Select value={projectId} onChange={(event) => setProjectId(event.target.value)} aria-label="Projeto da regra">
              {projects.map((project) => (
                <option key={project.id} value={project.id}>
                  {project.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Grupo do projeto" className="min-w-36 flex-1">
            <Select value={groupType} onChange={(event) => setGroupType(event.target.value)} aria-label="Grupo do projeto na regra">
              {PROJECT_GROUPS.map((group) => (
                <option key={group.value} value={group.value}>
                  {group.label}
                </option>
              ))}
            </Select>
          </Field>
          <Button onClick={addProject} disabled={!projectId}>
            Adicionar
          </Button>
        </div>
        {error && <ErrorBox error={error} className="mx-0 my-0" />}
      </div>
    </Modal>
  )
}

function RemoveRule({ org, rule, onDone, onClose }: { org: string; rule: GroupEntitlement; onDone: () => void; onClose: () => void }) {
  const [error, setError] = useState<string | null>(null)
  const name = rule.group?.displayName ?? rule.id
  const remove = useMutation({
    mutationFn: () => ado({ org, host: 'vsaex', method: 'DELETE', path: `_apis/groupentitlements/${seg(rule.id)}`, apiVersion: '7.1-preview.1' }),
    onSuccess: onDone,
    onError: (reason) => setError(errMsg(reason))
  })
  return (
    <ConfirmTyped open title="Remover regra de grupo" expected={name} confirmLabel="Remover regra" busy={remove.isPending} error={error} onConfirm={() => remove.mutate()} onClose={onClose}>
      A regra de <b>{name}</b> deixa de atribuir nível de acesso e projetos.
    </ConfirmTyped>
  )
}
