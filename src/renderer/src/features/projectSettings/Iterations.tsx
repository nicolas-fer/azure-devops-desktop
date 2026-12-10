import { AdoIcon } from '@/components/AdoIcon'
import { useState, type FormEvent } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { CalendarPlus, FolderInput } from 'lucide-react'
import { ado, seg, webUrl } from '@/lib/api'
import { useScope } from '@/lib/context'
import {
  Button,
  Empty,
  ErrorBox,
  ExternalButton,
  Field,
  IconButton,
  Input,
  Loading,
  Modal,
  PageHeader,
  Section,
  Select,
  Table,
  Tabs
} from '@/components/ui'
import { errMsg } from './shared'
import {
  dateInput,
  flattenNodes,
  isSameOrDescendant,
  isoFromInput,
  nodePath,
  useClassificationTree,
  type NodeRow,
  type Structure
} from './classification'

type Tab = 'iterations' | 'areas'
type Dialog =
  | { kind: 'create'; parent: NodeRow }
  | { kind: 'edit'; row: NodeRow }
  | { kind: 'move'; row: NodeRow }
  | { kind: 'delete'; row: NodeRow }
  | null

export function Iterations() {
  const { org, project } = useScope()
  const [tab, setTab] = useState<Tab>('iterations')
  const structure: Structure = tab === 'areas' ? 'Areas' : 'Iterations'

  return (
    <>
      <PageHeader
        title="Configuração do projeto"
        breadcrumb={<span>Configurações do projeto · {project}</span>}
        actions={<ExternalButton url={webUrl(org, `${seg(project)}/_settings/work`)} />}
      >
        <Tabs<Tab>
          value={tab}
          onChange={setTab}
          tabs={[
            { key: 'iterations', label: 'Iterações' },
            { key: 'areas', label: 'Áreas' }
          ]}
        />
      </PageHeader>
      <ClassificationTree org={org} project={project} structure={structure} />
    </>
  )
}

function ClassificationTree({ org, project, structure }: { org: string; project: string; structure: Structure }) {
  const tree = useClassificationTree(org, project, structure)
  const qc = useQueryClient()
  const [dialog, setDialog] = useState<Dialog>(null)
  const [error, setError] = useState<string | null>(null)
  const isIter = structure === 'Iterations'

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['ps', org, project, 'classification', structure] })
    qc.invalidateQueries({ queryKey: ['ps', org, project, 'classification'] })
    qc.invalidateQueries({ queryKey: ['ps', org, project, 'team-iterations'] })
  }

  const close = () => {
    setDialog(null)
    setError(null)
  }

  const save = useMutation({
    mutationFn: (v: { name: string; start: string; finish: string }) => {
      const attributes =
        isIter && (v.start || v.finish)
          ? { startDate: v.start ? isoFromInput(v.start) : undefined, finishDate: v.finish ? isoFromInput(v.finish) : undefined }
          : undefined
      if (dialog?.kind === 'edit') {
        return ado({
          org,
          method: 'PATCH',
          path: `${seg(project)}/_apis/wit/classificationnodes/${nodePath(structure, dialog.row.chain)}`,
          contentType: 'application/json',
          body: { name: v.name, ...(attributes ? { attributes } : {}) }
        })
      }
      const parent = dialog?.kind === 'create' ? dialog.parent.chain : []
      return ado({
        org,
        method: 'POST',
        path: `${seg(project)}/_apis/wit/classificationnodes/${nodePath(structure, parent)}`,
        body: { name: v.name, ...(attributes ? { attributes } : {}) }
      })
    },
    onSuccess: () => {
      close()
      invalidate()
    },
    onError: (e) => setError(errMsg(e))
  })

  const move = useMutation({
    mutationFn: ({ row, targetParent }: { row: NodeRow; targetParent: NodeRow }) =>
      ado({
        org,
        method: 'POST',
        path: `${seg(project)}/_apis/wit/classificationnodes/${nodePath(structure, targetParent.chain)}`,
        body: { id: row.node.id }
      }),
    onSuccess: () => {
      close()
      invalidate()
    },
    onError: (e) => setError(errMsg(e))
  })

  const remove = useMutation({
    mutationFn: ({ row, reclassifyId }: { row: NodeRow; reclassifyId: number }) =>
      ado({
        org,
        method: 'DELETE',
        path: `${seg(project)}/_apis/wit/classificationnodes/${nodePath(structure, row.chain)}`,
        query: { $reclassifyId: reclassifyId }
      }),
    onSuccess: () => {
      close()
      invalidate()
    },
    onError: (e) => setError(errMsg(e))
  })

  if (tree.isLoading) return <Loading />
  if (tree.isError) return <div className="p-6"><ErrorBox error={tree.error} onRetry={() => tree.refetch()} /></div>
  if (!tree.data) return null
  const rows = flattenNodes(tree.data)

  return (
    <div className="flex flex-col gap-4 p-6">
      <div className="flex items-center gap-2">
        <span className="text-sm text-muted">
          {rows.length - 1} {isIter ? (rows.length - 1 === 1 ? 'iteração' : 'iterações') : rows.length - 1 === 1 ? 'área' : 'áreas'}
        </span>
        <div className="flex-1" />
        <Button variant="primary" icon={<AdoIcon name="CalculatorAddition" size={16} className="size-3.5" />} onClick={() => setDialog({ kind: 'create', parent: rows[0] })}>
          {isIter ? 'Nova iteração' : 'Nova área'}
        </Button>
      </div>
      <Section title={isIter ? 'Árvore de iterações' : 'Árvore de áreas'}>
        <Table
          persistKey="projectSettings.iterations"
          rows={rows}
          rowKey={(r) => r.node.identifier}
          columns={[
            {
              key: 'name',
              header: 'Nome',
              render: (r) => (
                <span className="flex items-center gap-2" style={{ paddingLeft: r.depth * 16 }}>
                  <span className={r.isRoot ? 'font-semibold' : r.depth === 1 ? 'font-semibold' : ''}>{r.node.name}</span>
                  {r.isRoot && <span className="text-[12px] text-muted">raiz</span>}
                </span>
              )
            },
            ...(isIter
              ? [
                  {
                    key: 'start',
                    header: 'Início',
                    render: (r: NodeRow) => <span className="narrow text-muted">{dateInput(r.node.attributes?.startDate) || '—'}</span>
                  },
                  {
                    key: 'finish',
                    header: 'Fim',
                    render: (r: NodeRow) => <span className="narrow text-muted">{dateInput(r.node.attributes?.finishDate) || '—'}</span>
                  }
                ]
              : []),
            {
              key: 'act',
              header: '',
              align: 'right' as const,
              width: 168,
              render: (r: NodeRow) => (
                <span className="flex justify-end gap-1">
                  <IconButton title={isIter ? 'Novo filho (sub-iteração)' : 'Novo filho (sub-área)'} onClick={() => setDialog({ kind: 'create', parent: r })}>
                    {isIter ? <CalendarPlus className="size-3.5" /> : <AdoIcon name="CalculatorAddition" size={16} className="size-3.5" />}
                  </IconButton>
                  {!r.isRoot && (
                    <>
                      <IconButton title={`Editar ${r.node.name}`} onClick={() => setDialog({ kind: 'edit', row: r })}>
                        <AdoIcon name="Edit" size={16} className="size-3.5" />
                      </IconButton>
                      <IconButton title={`Mover ${r.node.name}`} onClick={() => setDialog({ kind: 'move', row: r })}>
                        <FolderInput className="size-3.5" />
                      </IconButton>
                      <IconButton title={`Excluir ${r.node.name}`} onClick={() => setDialog({ kind: 'delete', row: r })}>
                        <AdoIcon name="Delete" size={16} className="size-3.5" />
                      </IconButton>
                    </>
                  )}
                </span>
              )
            }
          ]}
        />
      </Section>
      {rows.length === 1 && <Empty title={isIter ? 'Nenhuma iteração criada' : 'Nenhuma área criada'} />}

      {(dialog?.kind === 'create' || dialog?.kind === 'edit') && (
        <NodeModal
          mode={dialog.kind}
          title={
            dialog.kind === 'create'
              ? `${isIter ? 'Nova iteração' : 'Nova área'} em ${dialog.parent.node.name}`
              : `Editar ${dialog.row.node.name}`
          }
          isIter={isIter}
          initialName={dialog.kind === 'edit' ? dialog.row.node.name : ''}
          initialStart={dialog.kind === 'edit' ? dateInput(dialog.row.node.attributes?.startDate) : ''}
          initialFinish={dialog.kind === 'edit' ? dateInput(dialog.row.node.attributes?.finishDate) : ''}
          busy={save.isPending}
          error={error}
          onSubmit={(v) => save.mutate(v)}
          onClose={close}
        />
      )}

      {dialog?.kind === 'move' && (
        <MoveNodeModal
          row={dialog.row}
          rows={rows}
          isIter={isIter}
          busy={move.isPending}
          error={error}
          onMove={(targetParent) => move.mutate({ row: dialog.row, targetParent })}
          onClose={close}
        />
      )}

      {dialog?.kind === 'delete' && (
        <DeleteNodeModal
          row={dialog.row}
          rows={rows}
          isIter={isIter}
          busy={remove.isPending}
          error={error}
          onConfirm={(reclassifyId) => remove.mutate({ row: dialog.row, reclassifyId })}
          onClose={close}
        />
      )}
    </div>
  )
}

function NodeModal({
  mode,
  title,
  isIter,
  initialName,
  initialStart,
  initialFinish,
  busy,
  error,
  onSubmit,
  onClose
}: {
  mode: 'create' | 'edit'
  title: string
  isIter: boolean
  initialName: string
  initialStart: string
  initialFinish: string
  busy: boolean
  error: string | null
  onSubmit: (v: { name: string; start: string; finish: string }) => void
  onClose: () => void
}) {
  const [name, setName] = useState(initialName)
  const [start, setStart] = useState(initialStart)
  const [finish, setFinish] = useState(initialFinish)
  const dateError = start && finish && finish < start ? 'A data final deve ser igual ou posterior à inicial.' : null
  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!name.trim() || dateError || busy) return
    onSubmit({ name: name.trim(), start, finish })
  }
  return (
    <Modal
      open
      onClose={() => !busy && onClose()}
      title={title}
      width={460}
      footer={
        <>
          <Button onClick={onClose} disabled={busy}>
            Cancelar
          </Button>
          <Button variant="primary" type="submit" form="node-modal-form" loading={busy} disabled={!name.trim() || !!dateError}>
            {mode === 'create' ? 'Criar' : 'Salvar'}
          </Button>
        </>
      }
    >
      <form id="node-modal-form" onSubmit={submit} className="flex flex-col gap-3">
        <Field label="Nome">
          <Input autoFocus value={name} onChange={(e) => setName(e.target.value)} maxLength={256} />
        </Field>
        {isIter && (
          <div className="grid grid-cols-2 gap-3">
            <Field label="Data de início">
              <Input type="date" value={start} onChange={(e) => setStart(e.target.value)} />
            </Field>
            <Field label="Data de término" hint={dateError ? <span className="text-fail-ink">{dateError}</span> : undefined}>
              <Input type="date" value={finish} onChange={(e) => setFinish(e.target.value)} />
            </Field>
          </div>
        )}
        {error && <ErrorBox error={error} className="mx-0 my-0" />}
      </form>
    </Modal>
  )
}

function MoveNodeModal({
  row,
  rows,
  isIter,
  busy,
  error,
  onMove,
  onClose
}: {
  row: NodeRow
  rows: NodeRow[]
  isIter: boolean
  busy: boolean
  error: string | null
  onMove: (targetParent: NodeRow) => void
  onClose: () => void
}) {
  const currentParentKey = row.chain.slice(0, -1).join('/')
  const candidates = rows.filter((r) => !isSameOrDescendant(r.chain, row.chain) && r.chain.join('/') !== currentParentKey)
  const [targetId, setTargetId] = useState<number>(candidates[0]?.node.id ?? 0)
  const target = candidates.find((c) => c.node.id === targetId)

  return (
    <Modal
      open
      onClose={() => !busy && onClose()}
      title={`Mover ${isIter ? 'iteração' : 'área'}`}
      width={460}
      footer={
        <>
          <Button onClick={onClose} disabled={busy}>
            Cancelar
          </Button>
          <Button variant="primary" loading={busy} disabled={!target} onClick={() => target && onMove(target)}>
            Mover
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3 text-sm">
        <div>
          Mover <b>{row.node.name}</b> para dentro de:
        </div>
        {candidates.length === 0 ? (
          <div className="text-muted">Não há outro destino disponível nesta árvore.</div>
        ) : (
          <Field label="Novo nó pai">
            <Select value={targetId} onChange={(e) => setTargetId(Number(e.target.value))} className="w-full">
              {candidates.map((c) => (
                <option key={c.node.id} value={c.node.id}>
                  {c.isRoot ? `${c.node.name} (raiz)` : `${'— '.repeat(c.depth)}${c.node.name}`}
                </option>
              ))}
            </Select>
          </Field>
        )}
        {error && <ErrorBox error={error} className="mx-0 my-0" />}
      </div>
    </Modal>
  )
}

function DeleteNodeModal({
  row,
  rows,
  isIter,
  busy,
  error,
  onConfirm,
  onClose
}: {
  row: NodeRow
  rows: NodeRow[]
  isIter: boolean
  busy: boolean
  error: string | null
  onConfirm: (reclassifyId: number) => void
  onClose: () => void
}) {
  const candidates = rows.filter((r) => !isSameOrDescendant(r.chain, row.chain))
  const [reclassifyId, setReclassifyId] = useState<number>(candidates[0]?.node.id ?? rows[0]?.node.id ?? 0)

  return (
    <Modal
      open
      onClose={() => !busy && onClose()}
      title={isIter ? 'Excluir iteração' : 'Excluir área'}
      width={480}
      footer={
        <>
          <Button onClick={onClose} disabled={busy}>
            Cancelar
          </Button>
          <Button variant="danger" loading={busy} disabled={!reclassifyId} onClick={() => onConfirm(reclassifyId)}>
            Excluir e reatribuir
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3 text-sm">
        <div>
          <b>{row.node.name}</b> e os nós abaixo dele serão excluídos. Escolha para onde reatribuir os work items vinculados:
        </div>
        <Field label={isIter ? 'Reatribuir work items para a iteração' : 'Reatribuir work items para a área'}>
          <Select value={reclassifyId} onChange={(e) => setReclassifyId(Number(e.target.value))} className="w-full">
            {candidates.map((c) => (
              <option key={c.node.id} value={c.node.id}>
                {c.isRoot ? `${c.node.name} (raiz)` : `${'— '.repeat(c.depth)}${c.node.name}`}
              </option>
            ))}
          </Select>
        </Field>
        {error && <ErrorBox error={error} className="mx-0 my-0" />}
      </div>
    </Modal>
  )
}
