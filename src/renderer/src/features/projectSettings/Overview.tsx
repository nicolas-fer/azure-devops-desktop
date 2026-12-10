import { AdoIcon } from '@/components/AdoIcon'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ado, seg, webUrl } from '@/lib/api'
import { useScope } from '@/lib/context'
import {
  Avatar,
  Badge,
  Button,
  Code,
  ErrorBox,
  ExternalButton,
  Field,
  IconButton,
  Input,
  Loading,
  PageHeader,
  Section,
  Select,
  StateLabel,
  Textarea
} from '@/components/ui'
import { ConfirmTyped, errMsg, useProjectDetail } from './shared'
import type { ProjectDetail as Detail } from './shared'
import {
  addMembership,
  fetchMemberships,
  removeMembership,
  useProjectGroups,
  useProjectScopeDescriptor,
  type GraphSubject
} from './geralParts/graphHelpers'
import { SubjectPickerModal } from './geralParts/SubjectPickerModal'

const SERVICES = [
  { id: 'ms.vss-work.agile', label: 'Boards', description: 'Quadros Kanban, backlogs, sprints e work items.' },
  { id: 'ms.vss-code.version-control', label: 'Repos', description: 'Repositórios Git, pull requests e revisões de código.' },
  { id: 'ms.vss-build.pipelines', label: 'Pipelines', description: 'Builds, releases e automação de CI/CD.' },
  { id: 'ms.vss-packaging-web.feed', label: 'Artifacts', description: 'Feeds de pacotes NuGet, npm, Maven e Python.' }
] as const

interface FeatureState {
  featureId: string
  state: 'enabled' | 'disabled' | 'undefined'
}

export function Overview() {
  const { org, project } = useScope()
  const detail = useProjectDetail(org, project)
  const qc = useQueryClient()
  const navigate = useNavigate()
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)

  const del = useMutation({
    mutationFn: (id: string) => ado({ org, method: 'DELETE', path: `_apis/projects/${seg(id)}` }),
    onSuccess: () => {
      try {
        const last = JSON.parse(localStorage.getItem('devops-desktop:last') ?? '{}') as { project?: string }
        if (last.project && decodeURIComponent(last.project) === project) localStorage.removeItem('devops-desktop:last')
      } catch {
        // ignore storage error
      }
      qc.invalidateQueries({ queryKey: [org, 'projects'] })
      navigate(`/${org}/_home`, { replace: true })
    },
    onError: (e) => setDeleteError(errMsg(e))
  })

  return (
    <>
      <PageHeader
        title="Visão geral"
        breadcrumb={<span>Configurações do projeto · {project}</span>}
        actions={<ExternalButton url={webUrl(org, `${seg(project)}/_settings/projects`)} />}
      />
      <div className="flex flex-col gap-6 p-6">
        {detail.isLoading && <Loading />}
        {detail.isError && <ErrorBox error={detail.error} onRetry={() => detail.refetch()} />}
        {detail.data && (
          <>
            <Section title="Dados do projeto">
              <OverviewForm key={`${detail.data.id}-${detail.data.revision}`} p={detail.data} org={org} />
            </Section>

            <Section title="Configuração">
              <dl className="grid grid-cols-[180px_1fr] gap-x-4 gap-y-2 p-3 text-sm">
                <dt className="text-muted">Processo</dt>
                <dd className="flex items-center gap-2">
                  <span>{detail.data.capabilities?.processTemplate?.templateName ?? '—'}</span>
                  <Link to={`/${org}/_settings/processes`} className="text-[12px] text-link hover:text-link-hover hover:underline">
                    Ver processos da organização
                  </Link>
                </dd>
                <dt className="text-muted">Controle de versão</dt>
                <dd>{detail.data.capabilities?.versioncontrol?.sourceControlType ?? '—'}</dd>
                <dt className="text-muted">Time padrão</dt>
                <dd>{detail.data.defaultTeam?.name ?? '—'}</dd>
                <dt className="text-muted">ID do projeto</dt>
                <dd>
                  <Code>{detail.data.id}</Code>
                </dd>
              </dl>
            </Section>

            <ProjectAdminsSection org={org} projectId={detail.data.id} />

            <ProjectServicesSection org={org} project={project} projectId={detail.data.id} />

            <Section title="Zona de perigo">
              <div className="flex flex-wrap items-center gap-3 p-3">
                <div className="flex-1 text-sm">
                  <div className="font-semibold">Excluir projeto</div>
                  <div className="text-muted">Remove o projeto, seus repositórios, quadros e pipelines. Não pode ser desfeito.</div>
                </div>
                <Button
                  variant="danger"
                  icon={<AdoIcon name="Delete" size={16} className="size-3.5" />}
                  onClick={() => {
                    setDeleteError(null)
                    setConfirmDelete(true)
                  }}
                >
                  Excluir projeto
                </Button>
              </div>
            </Section>
          </>
        )}
      </div>

      {confirmDelete && detail.data && (
        <ConfirmTyped
          open
          title="Excluir projeto"
          expected={project}
          confirmLabel="Excluir projeto"
          busy={del.isPending}
          error={deleteError}
          onConfirm={() => del.mutate(detail.data!.id)}
          onClose={() => setConfirmDelete(false)}
        >
          Esta ação exclui <b>{project}</b> e todo o seu conteúdo.
        </ConfirmTyped>
      )}
    </>
  )
}

function OverviewForm({ p, org }: { p: Detail; org: string }) {
  const qc = useQueryClient()
  const navigate = useNavigate()
  const [name, setName] = useState(p.name)
  const [description, setDescription] = useState(p.description ?? '')
  const [visibility, setVisibility] = useState(p.visibility === 'public' ? 'public' : 'private')
  const [saved, setSaved] = useState(false)
  const dirty = name.trim() !== p.name || description !== (p.description ?? '') || visibility !== (p.visibility === 'public' ? 'public' : 'private')

  const save = useMutation({
    mutationFn: () =>
      ado<Detail>({
        org,
        method: 'PATCH',
        path: `_apis/projects/${seg(p.id)}`,
        body: { name: name.trim(), description, visibility }
      }),
    onSuccess: (updated) => {
      setSaved(true)
      qc.invalidateQueries({ queryKey: [org, 'projects'] })
      qc.invalidateQueries({ queryKey: ['ps', org] })
      qc.invalidateQueries({ queryKey: [org, 'project'] })
      if (updated.name !== p.name) navigate(`/${org}/${seg(updated.name)}/_settings/overview`, { replace: true })
    }
  })

  return (
    <form
      className="flex flex-col gap-3 p-3"
      onSubmit={(e) => {
        e.preventDefault()
        if (dirty && name.trim()) save.mutate()
      }}
    >
      <div className="grid gap-3 sm:grid-cols-[1fr_200px]">
        <Field label="Nome">
          <Input value={name} onChange={(e) => { setName(e.target.value); setSaved(false) }} maxLength={64} />
        </Field>
        <Field label="Visibilidade">
          <Select value={visibility} onChange={(e) => { setVisibility(e.target.value); setSaved(false) }} className="w-full">
            <option value="private">Privado</option>
            <option value="public">Público</option>
          </Select>
        </Field>
      </div>
      <Field label="Descrição">
        <Textarea value={description} onChange={(e) => { setDescription(e.target.value); setSaved(false) }} rows={3} />
      </Field>
      {save.isError && <ErrorBox error={save.error} className="mx-0 my-0" />}
      <div className="flex items-center gap-3">
        <Button type="submit" variant="primary" icon={<AdoIcon name="Save" size={16} className="size-3.5" />} loading={save.isPending} disabled={!dirty || !name.trim()}>
          Salvar alterações
        </Button>
        {saved && !dirty && <span className="text-sm text-done-ink">Alterações salvas.</span>}
      </div>
    </form>
  )
}

function ProjectAdminsSection({ org, projectId }: { org: string; projectId: string }) {
  const qc = useQueryClient()
  const scope = useProjectScopeDescriptor(org, projectId)
  const groups = useProjectGroups(org, scope.data)
  const adminGroup = (groups.data ?? []).find(
    (g) => g.displayName === 'Project Administrators' || g.principalName?.endsWith('\\Project Administrators')
  )
  const [pickOpen, setPickOpen] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)

  const members = useQuery({
    queryKey: ['ps', org, 'project-admins', adminGroup?.descriptor],
    enabled: !!adminGroup?.descriptor,
    queryFn: () => fetchMemberships(org, adminGroup!.descriptor, 'down')
  })

  const invalidate = () => qc.invalidateQueries({ queryKey: ['ps', org, 'project-admins', adminGroup?.descriptor] })

  const add = useMutation({
    mutationFn: (subject: GraphSubject) => addMembership(org, subject.descriptor!, adminGroup!.descriptor),
    onSuccess: () => {
      setActionError(null)
      setPickOpen(false)
      invalidate()
    },
    onError: (e) => setActionError(errMsg(e))
  })

  const remove = useMutation({
    mutationFn: (subject: GraphSubject) => removeMembership(org, subject.descriptor!, adminGroup!.descriptor),
    onSuccess: () => {
      setActionError(null)
      invalidate()
    },
    onError: (e) => setActionError(errMsg(e))
  })

  const list = members.data ?? []

  return (
    <>
      <Section
        title="Administradores do projeto"
        actions={
          adminGroup && (
            <Button
              size="sm"
              icon={<AdoIcon name="CalculatorAddition" size={16} className="size-3.5" />}
              onClick={() => {
                setActionError(null)
                setPickOpen(true)
              }}
            >
              Adicionar administrador
            </Button>
          )
        }
      >
        {(scope.isLoading || groups.isLoading || members.isLoading) && <Loading label="Carregando administradores…" />}
        {scope.isError && <ErrorBox error={scope.error} onRetry={() => scope.refetch()} />}
        {groups.isError && <ErrorBox error={groups.error} onRetry={() => groups.refetch()} />}
        {members.isError && <ErrorBox error={members.error} onRetry={() => members.refetch()} />}
        {actionError && !pickOpen && <ErrorBox error={actionError} />}
        {members.data &&
          (list.length === 0 ? (
            <div className="p-3 text-sm text-muted">Nenhum administrador encontrado.</div>
          ) : (
            <ul className="divide-y divide-border">
              {list.map((m) => (
                <li key={m.descriptor ?? m.displayName} className="flex items-center gap-2.5 px-3 py-2 text-sm">
                  <Avatar name={m.displayName} size={22} />
                  <div className="min-w-0 flex-1">
                    <span className="font-medium">{m.displayName}</span>
                    {(m.mailAddress || m.principalName) && (
                      <span className="ml-2 text-[12px] text-muted">{m.mailAddress || m.principalName}</span>
                    )}
                  </div>
                  {m.subjectKind === 'Group' && <Badge>Grupo</Badge>}
                  {m.descriptor && (
                    <IconButton
                      title={`Remover ${m.displayName}`}
                      disabled={list.length <= 1 || remove.isPending}
                      onClick={() => remove.mutate(m)}
                    >
                      <AdoIcon name="Delete" size={16} className="size-3.5" />
                    </IconButton>
                  )}
                </li>
              ))}
            </ul>
          ))}
      </Section>

      {pickOpen && adminGroup && (
        <SubjectPickerModal
          open
          title="Adicionar administrador do projeto"
          org={org}
          excludeDescriptors={list.map((m) => m.descriptor).filter((d): d is string => !!d)}
          busy={add.isPending}
          error={actionError}
          onSelect={(s) => add.mutate(s)}
          onClose={() => {
            setPickOpen(false)
            setActionError(null)
          }}
        />
      )}
    </>
  )
}

function ProjectServicesSection({ org, project, projectId }: { org: string; project: string; projectId: string }) {
  const qc = useQueryClient()
  const [toggleError, setToggleError] = useState<string | null>(null)
  const states = useQuery({
    queryKey: ['ps', org, projectId, 'feature-states'],
    queryFn: () =>
      ado<{ featureStates: Record<string, FeatureState> }>({
        org,
        method: 'POST',
        apiVersion: '7.1-preview.1',
        path: `_apis/FeatureManagement/FeatureStatesQuery/host/project/${seg(projectId)}`,
        body: { featureIds: SERVICES.map((s) => s.id) }
      })
  })

  const toggle = useMutation({
    mutationFn: ({ featureId, enabled }: { featureId: string; enabled: boolean }) =>
      ado({
        org,
        method: 'PATCH',
        apiVersion: '7.1-preview.1',
        path: `_apis/FeatureManagement/FeatureStates/host/project/${seg(projectId)}/${seg(featureId)}`,
        body: {
          featureId,
          scope: { userScoped: false, settingScope: 'project' },
          state: enabled ? 'enabled' : 'disabled'
        }
      }),
    onSuccess: () => {
      setToggleError(null)
      qc.invalidateQueries({ queryKey: ['ps', org, projectId, 'feature-states'] })
    },
    onError: (e) => setToggleError(errMsg(e))
  })

  return (
    <Section
      title="Serviços do Azure DevOps"
      actions={<ExternalButton url={webUrl(org, `${seg(project)}/_settings/projects`)} label="Abrir no portal" />}
    >
      {states.isLoading && <Loading label="Carregando serviços…" />}
      {states.isError && <ErrorBox error={states.error} onRetry={() => states.refetch()} />}
      {toggleError && <ErrorBox error={toggleError} />}
      {states.data && (
        <ul className="divide-y divide-border">
          {SERVICES.map((svc) => {
            const st = states.data.featureStates?.[svc.id]?.state
            const enabled = st !== 'disabled'
            return (
              <li key={svc.id} className="flex items-center gap-3 px-3 py-2.5 text-sm">
                <div className="min-w-0 flex-1">
                  <div className="font-semibold">{svc.label}</div>
                  <div className="text-[12px] text-muted">{svc.description}</div>
                </div>
                <StateLabel zone={enabled ? 'done' : 'idle'}>{enabled ? 'Ativado' : 'Desativado'}</StateLabel>
                <Button
                  size="sm"
                  loading={toggle.isPending && toggle.variables?.featureId === svc.id}
                  disabled={toggle.isPending}
                  onClick={() => toggle.mutate({ featureId: svc.id, enabled: !enabled })}
                >
                  {enabled ? 'Desativar' : 'Ativar'}
                </Button>
              </li>
            )
          })}
        </ul>
      )}
    </Section>
  )
}
