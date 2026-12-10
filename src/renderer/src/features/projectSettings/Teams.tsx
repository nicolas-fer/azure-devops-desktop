import { AdoIcon } from '@/components/AdoIcon'
import { useState, type FormEvent } from 'react'
import { Route, Routes, useNavigate } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ado, adoList, seg, type Team } from '@/lib/api'
import { useScope, useTeams } from '@/lib/context'
import {
  Avatar,
  Badge,
  Button,
  Empty,
  ErrorBox,
  Field,
  IconButton,
  Input,
  Loading,
  Modal,
  PageHeader,
  Section,
  Table,
  Textarea
} from '@/components/ui'
import { ConfirmTyped, NamedModal, errMsg, useProjectDetail } from './shared'
import { addMembership, GRAPH, searchGraphSubjects, type GraphSubject } from './geralParts/graphHelpers'
import { TeamDetailPage, type TeamMemberDto } from './geralParts/TeamDetailPage'

type Dialog = { kind: 'create' } | { kind: 'edit'; team: Team } | { kind: 'delete'; team: Team } | null

export function Teams() {
  return (
    <Routes>
      <Route index element={<TeamsList />} />
      <Route path=":teamId" element={<TeamDetailPage />} />
    </Routes>
  )
}

function TeamMemberCount({ org, project, teamId }: { org: string; project: string; teamId: string }) {
  const q = useQuery({
    queryKey: ['ps', org, project, 'team-members', teamId],
    queryFn: () =>
      adoList<TeamMemberDto>({
        org,
        path: `_apis/projects/${seg(project)}/teams/${teamId}/members`,
        query: { $top: 200 }
      })
  })
  if (q.isLoading) return <span className="text-muted">…</span>
  if (q.isError) return <span className="text-muted">—</span>
  const count = q.data?.length ?? 0
  return <span className="narrow font-semibold">{count}</span>
}

function TeamsList() {
  const { org, project } = useScope()
  const navigate = useNavigate()
  const teams = useTeams(org, project)
  const detail = useProjectDetail(org, project)
  const qc = useQueryClient()
  const [dialog, setDialog] = useState<Dialog>(null)
  const [error, setError] = useState<string | null>(null)

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: [org, project, 'teams'] })
    qc.invalidateQueries({ queryKey: ['ps', org, project] })
  }

  const create = useMutation({
    mutationFn: async (v: { name: string; description: string; admins: GraphSubject[] }) => {
      const created = await ado<Team>({
        org,
        method: 'POST',
        path: `_apis/projects/${seg(project)}/teams`,
        body: { name: v.name, description: v.description }
      })
      if (v.admins.length > 0) {
        const desc = await ado<{ value: string }>({ ...GRAPH, org, path: `_apis/graph/descriptors/${seg(created.id)}` })
        for (const adm of v.admins) {
          if (adm.descriptor) {
            await addMembership(org, adm.descriptor, desc.value)
          }
        }
      }
      return created
    },
    onSuccess: () => {
      setDialog(null)
      setError(null)
      invalidate()
    },
    onError: (e) => setError(errMsg(e))
  })

  const update = useMutation({
    mutationFn: (v: { name: string; description: string; id: string }) =>
      ado<Team>({
        org,
        method: 'PATCH',
        path: `_apis/projects/${seg(project)}/teams/${v.id}`,
        body: { name: v.name, description: v.description }
      }),
    onSuccess: () => {
      setDialog(null)
      setError(null)
      invalidate()
    },
    onError: (e) => setError(errMsg(e))
  })

  const remove = useMutation({
    mutationFn: (t: Team) => ado({ org, method: 'DELETE', path: `_apis/projects/${seg(project)}/teams/${t.id}` }),
    onSuccess: () => {
      setDialog(null)
      setError(null)
      invalidate()
    },
    onError: (e) => setError(errMsg(e))
  })

  const defaultId = detail.data?.defaultTeam?.id
  const close = () => {
    setDialog(null)
    setError(null)
  }

  return (
    <>
      <PageHeader
        title="Times"
        subtitle={teams.data ? `${teams.data.length} ${teams.data.length === 1 ? 'time' : 'times'}` : undefined}
        breadcrumb={<span>Configurações do projeto · {project}</span>}
        actions={
          <Button variant="primary" icon={<AdoIcon name="CalculatorAddition" size={16} className="size-3.5" />} onClick={() => setDialog({ kind: 'create' })}>
            Novo time
          </Button>
        }
      />
      <div className="flex flex-col gap-4 p-6">
        {teams.isLoading && <Loading />}
        {teams.isError && <ErrorBox error={teams.error} onRetry={() => teams.refetch()} />}
        {teams.data &&
          (teams.data.length === 0 ? (
            <Empty title="Nenhum time neste projeto" />
          ) : (
            <Section title="Times do projeto">
              <Table
                persistKey="projectSettings.teams"
                rows={teams.data}
                rowKey={(t) => t.id}
                onRowClick={(t) => navigate(t.id)}
                columns={[
                  {
                    key: 'name',
                    header: 'Nome',
                    render: (t) => (
                      <span className="flex items-center gap-2">
                        <span className="font-semibold">{t.name}</span>
                        {t.id === defaultId && <Badge>Time padrão</Badge>}
                      </span>
                    ),
                    sortValue: (t) => t.name
                  },
                  {
                    key: 'members',
                    header: 'Membros',
                    align: 'right',
                    width: 100,
                    render: (t) => <TeamMemberCount org={org} project={project} teamId={t.id} />
                  },
                  { key: 'desc', header: 'Descrição', render: (t) => <span className="text-muted">{t.description || '—'}</span> },
                  {
                    key: 'act',
                    header: '',
                    align: 'right',
                    width: 96,
                    render: (t) => (
                      <span className="flex justify-end gap-1" onClick={(e) => e.stopPropagation()}>
                        <IconButton title={`Editar ${t.name}`} onClick={() => setDialog({ kind: 'edit', team: t })}>
                          <AdoIcon name="Edit" size={16} className="size-3.5" />
                        </IconButton>
                        <IconButton title={`Excluir ${t.name}`} onClick={() => setDialog({ kind: 'delete', team: t })} disabled={t.id === defaultId}>
                          <AdoIcon name="Delete" size={16} className="size-3.5" />
                        </IconButton>
                      </span>
                    )
                  }
                ]}
              />
            </Section>
          ))}
        <p className="text-[12px] text-muted">
          O time padrão do projeto não pode ser alterado por esta tela: a API pública não expõe essa escrita. Você pode mudá-lo no portal.
        </p>
      </div>

      {dialog?.kind === 'create' && (
        <CreateTeamModal
          org={org}
          busy={create.isPending}
          error={error}
          onSubmit={(v) => create.mutate(v)}
          onClose={close}
        />
      )}
      {dialog?.kind === 'edit' && (
        <NamedModal
          open
          title="Editar time"
          initialName={dialog.team.name}
          initialDescription={dialog.team.description ?? ''}
          withDescription
          submitLabel="Salvar"
          busy={update.isPending}
          error={error}
          onSubmit={(v) => update.mutate({ ...v, id: dialog.team.id })}
          onClose={close}
        />
      )}
      {dialog?.kind === 'delete' && (
        <ConfirmTyped
          open
          title="Excluir time"
          expected={dialog.team.name}
          confirmLabel="Excluir time"
          busy={remove.isPending}
          error={error}
          onConfirm={() => remove.mutate(dialog.team)}
          onClose={close}
        >
          O time <b>{dialog.team.name}</b> será excluído. Os itens atribuídos a ele não são apagados.
        </ConfirmTyped>
      )}
    </>
  )
}

function CreateTeamModal({
  org,
  busy,
  error,
  onSubmit,
  onClose
}: {
  org: string
  busy: boolean
  error: string | null
  onSubmit: (v: { name: string; description: string; admins: GraphSubject[] }) => void
  onClose: () => void
}) {
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [admins, setAdmins] = useState<GraphSubject[]>([])
  const [term, setTerm] = useState('')
  const trimmed = term.trim()

  const search = useQuery({
    queryKey: ['ps', org, 'team-admin-search', trimmed],
    enabled: trimmed.length >= 2,
    queryFn: () => searchGraphSubjects(org, trimmed, ['User'])
  })

  const selectedSet = new Set(admins.map((a) => a.descriptor))
  const candidates = (search.data ?? []).filter((s) => s.descriptor && !selectedSet.has(s.descriptor))

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!name.trim() || busy) return
    onSubmit({ name: name.trim(), description: description.trim(), admins })
  }

  return (
    <Modal
      open
      onClose={() => !busy && onClose()}
      title="Novo time"
      width={520}
      footer={
        <>
          <Button onClick={onClose} disabled={busy}>
            Cancelar
          </Button>
          <Button variant="primary" type="submit" form="create-team-form" loading={busy} disabled={!name.trim()}>
            Criar time
          </Button>
        </>
      }
    >
      <form id="create-team-form" onSubmit={submit} className="flex flex-col gap-3">
        <Field label="Nome">
          <Input autoFocus value={name} onChange={(e) => setName(e.target.value)} maxLength={256} />
        </Field>
        <Field label="Descrição">
          <Textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={3} />
        </Field>
        <Field label="Administradores">
          <div className="flex flex-col gap-2">
            {admins.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {admins.map((a) => (
                  <span
                    key={a.descriptor}
                    className="inline-flex items-center gap-1.5 rounded-full bg-fill px-2 py-0.5 text-[12px]"
                  >
                    <Avatar name={a.displayName} size={16} />
                    <span>{a.displayName}</span>
                    <button
                      type="button"
                      onClick={() => setAdmins((prev) => prev.filter((x) => x.descriptor !== a.descriptor))}
                      className="text-muted hover:text-fg"
                    >
                      <AdoIcon name="Cancel" size={16} className="size-3" />
                    </button>
                  </span>
                ))}
              </div>
            )}
            <div className="relative">
              <AdoIcon name="Search" size={16} className="pointer-events-none absolute top-1.5 left-2.5 size-4 text-muted" />
              <Input
                value={term}
                onChange={(e) => setTerm(e.target.value)}
                placeholder="Buscar usuário para adicionar…"
                className="pl-8"
              />
            </div>
            {trimmed.length >= 2 && candidates.length > 0 && (
              <ul className="max-h-36 divide-y divide-border overflow-auto rounded-sm border border-border">
                {candidates.map((c) => (
                  <li key={c.descriptor} className="flex items-center gap-2 px-2.5 py-1.5 text-sm">
                    <Avatar name={c.displayName} size={18} />
                    <span className="min-w-0 flex-1 truncate">{c.displayName}</span>
                    <Button
                      size="sm"
                      onClick={() => {
                        setAdmins((prev) => [...prev, c])
                        setTerm('')
                      }}
                    >
                      Adicionar
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Field>
        {error && <ErrorBox error={error} className="mx-0 my-0" />}
      </form>
    </Modal>
  )
}
