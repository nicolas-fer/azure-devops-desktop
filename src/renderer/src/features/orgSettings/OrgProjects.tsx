import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AdoIcon } from '@/components/AdoIcon'
import { ado, adoList, seg, type Project } from '@/lib/api'
import { useProjects, useScope } from '@/lib/context'
import { Badge, Button, Empty, ErrorBox, Field, Input, Loading, Modal, PageHeader, Section, Table, Tabs, TimeAgo, Toolbar, ToolbarSearch } from '@/components/ui'
import { CreateProjectModal } from '@/features/home/CreateProjectModal'
import { ConfirmTyped, errMsg } from '../projectSettings/shared'
import { RowMenu } from './geralParts/RowMenu'

export function OrgProjects() {
  const { org } = useScope()
  const projects = useProjects(org)
  const deleted = useQuery({
    queryKey: ['os', org, 'projects', 'deleted'],
    enabled: !!org,
    queryFn: () => adoList<Project>({ org, path: '_apis/projects', query: { stateFilter: 'deleted', $top: 200 } })
  })
  const qc = useQueryClient()
  const [tab, setTab] = useState<'active' | 'deleted'>('active')
  const [text, setText] = useState('')
  const [creating, setCreating] = useState(false)
  const [toDelete, setToDelete] = useState<Project | null>(null)
  const [toRename, setToRename] = useState<Project | null>(null)
  const [error, setError] = useState<string | null>(null)

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: [org, 'projects'] })
    qc.invalidateQueries({ queryKey: ['os', org, 'projects', 'deleted'] })
  }

  const remove = useMutation({
    mutationFn: (project: Project) => ado({ org, method: 'DELETE', path: `_apis/projects/${seg(project.id)}` }),
    onSuccess: () => {
      setToDelete(null)
      setError(null)
      invalidate()
    },
    onError: (reason) => setError(errMsg(reason))
  })

  const restore = useMutation({
    mutationFn: (project: Project) =>
      ado({ org, method: 'PATCH', path: `_apis/projects/${seg(project.id)}`, body: { state: 'wellFormed' } }),
    onSuccess: () => invalidate(),
    onError: (reason) => setError(errMsg(reason))
  })

  const source = tab === 'active' ? projects : deleted
  const shown = useMemo(() => {
    const query = text.trim().toLowerCase()
    const rows = source.data ?? []
    if (!query) return rows
    return rows.filter((project) => project.name.toLowerCase().includes(query) || (project.description ?? '').toLowerCase().includes(query))
  }, [source.data, text])

  return (
    <>
      <PageHeader
        title="Projetos"
        subtitle={source.data ? `${shown.length} ${shown.length === 1 ? 'projeto' : 'projetos'}` : undefined}
        actions={
          tab === 'active' ? (
            <Button variant="primary" icon={<AdoIcon name="CalculatorAddition" size={14} />} onClick={() => setCreating(true)}>
              Novo projeto
            </Button>
          ) : undefined
        }
      >
        <Tabs
          tabs={[
            { key: 'active', label: 'Projetos', count: projects.data?.length },
            { key: 'deleted', label: 'Excluídos recentemente', count: deleted.data?.length }
          ]}
          value={tab}
          onChange={setTab}
        />
      </PageHeader>
      <div className="flex flex-col gap-4 p-6">
        <Toolbar className="mx-0! my-0!">
          <ToolbarSearch value={text} onChange={(event) => setText(event.target.value)} placeholder="Filtrar por nome ou descrição" aria-label="Filtrar projetos" />
        </Toolbar>
        {error && tab === 'deleted' && <ErrorBox error={error} />}
        {source.isLoading && <Loading />}
        {source.isError && <ErrorBox error={source.error} onRetry={() => source.refetch()} />}
        {source.data &&
          (shown.length === 0 ? (
            <Empty title={text ? 'Nenhum projeto com esse filtro' : tab === 'active' ? 'Nenhum projeto nesta organização' : 'Nenhum projeto excluído recentemente'} />
          ) : (
            <Section title={tab === 'active' ? 'Projetos' : 'Excluídos recentemente'}>
              <Table
                persistKey="orgSettings.projects"
                rows={shown}
                rowKey={(project) => project.id}
                columns={[
                  { key: 'name', header: 'Nome', render: (project) => <span className="font-semibold">{project.name}</span>, sortValue: (project) => project.name },
                  { key: 'desc', header: 'Descrição', render: (project) => <span className="block max-w-[360px] truncate text-muted">{project.description || '—'}</span> },
                  { key: 'vis', header: 'Visibilidade', render: (project) => <Badge>{project.visibility === 'public' ? 'Público' : 'Privado'}</Badge> },
                  {
                    key: 'upd',
                    header: 'Última atualização',
                    render: (project) => (
                      <span className="text-muted">
                        <TimeAgo date={project.lastUpdateTime} />
                      </span>
                    ),
                    sortValue: (project) => project.lastUpdateTime
                  },
                  {
                    key: 'act',
                    header: '',
                    align: 'right',
                    width: 48,
                    render: (project) =>
                      tab === 'active' ? (
                        <RowMenu
                          title={`Ações de ${project.name}`}
                          items={[
                            {
                              key: 'rename',
                              label: 'Renomear',
                              onSelect: () => {
                                setError(null)
                                setToRename(project)
                              }
                            },
                            {
                              key: 'delete',
                              label: 'Excluir',
                              danger: true,
                              onSelect: () => {
                                setError(null)
                                setToDelete(project)
                              }
                            }
                          ]}
                        />
                      ) : (
                        <Button size="sm" loading={restore.isPending && restore.variables?.id === project.id} onClick={() => restore.mutate(project)}>
                          Restaurar
                        </Button>
                      )
                  }
                ]}
              />
            </Section>
          ))}
      </div>

      <CreateProjectModal org={org} open={creating} onClose={() => setCreating(false)} />
      {toRename && <RenameProject org={org} project={toRename} onDone={() => { setToRename(null); invalidate() }} onClose={() => setToRename(null)} />}
      {toDelete && (
        <ConfirmTyped
          open
          title="Excluir projeto"
          expected={toDelete.name}
          confirmLabel="Excluir projeto"
          busy={remove.isPending}
          error={error}
          onConfirm={() => remove.mutate(toDelete)}
          onClose={() => setToDelete(null)}
        >
          O projeto <b>{toDelete.name}</b>, com repositórios, quadros e pipelines, será excluído. Ele fica em Excluídos recentemente até a exclusão permanente.
        </ConfirmTyped>
      )}
    </>
  )
}

function RenameProject({ org, project, onDone, onClose }: { org: string; project: Project; onDone: () => void; onClose: () => void }) {
  const [name, setName] = useState(project.name)
  const [error, setError] = useState<string | null>(null)
  const save = useMutation({
    mutationFn: () => ado({ org, method: 'PATCH', path: `_apis/projects/${seg(project.id)}`, body: { name: name.trim() } }),
    onSuccess: onDone,
    onError: (reason) => setError(errMsg(reason))
  })
  return (
    <Modal
      open
      onClose={() => !save.isPending && onClose()}
      title="Renomear projeto"
      width={420}
      footer={
        <>
          <Button onClick={onClose} disabled={save.isPending}>
            Cancelar
          </Button>
          <Button variant="primary" loading={save.isPending} disabled={!name.trim() || name.trim() === project.name} onClick={() => save.mutate()}>
            Renomear
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <Field label="Nome">
          <Input value={name} onChange={(event) => setName(event.target.value)} aria-label="Novo nome do projeto" />
        </Field>
        {error && <ErrorBox error={error} className="mx-0 my-0" />}
      </div>
    </Modal>
  )
}
