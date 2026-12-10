// Página de um grupo de variáveis: Propriedades, grade de variáveis e barra de comandos (Salvar, Clonar, Segurança, Permissões, Checks, Excluir).
import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { KeyRound } from 'lucide-react'
import { AdoIcon } from '@/components/AdoIcon'
import { Button, Empty, ErrorBox, Field, IconButton, Input, Loading, Modal, PageHeader, Section, Select, Textarea } from '@/components/ui'
import { ado, adoList, seg } from '@/lib/api'
import { useProject } from '@/lib/context'
import { ConfirmModal, InlineNote } from '../common'
import { errorText } from '../errors'
import { ChecksPanel } from '../envParts/ChecksPanel'
import { PipelinePermissions } from '../envParts/PipelinePermissions'
import { SecurityModal } from '../envParts/SecurityModal'
import { useVariableGroup } from '../queries'
import type { VariableGroup } from '../types'

const AV = '7.1-preview.2'

interface VarRow {
  key: number
  name: string
  value: string
  isSecret: boolean
  /** Segredo já salvo e não alterado: a API devolve value nulo e o PUT precisa manter. */
  keepSecret: boolean
}

export interface GroupDraft {
  name: string
  description: string
  isKv: boolean
  endpointId: string
  vault: string
  rows: VarRow[]
}

interface RawVar {
  value?: string | null
  isSecret?: boolean
}

let rowSeq = 0
const newRow = (p: Partial<VarRow> = {}): VarRow => ({ key: ++rowSeq, name: '', value: '', isSecret: false, keepSecret: false, ...p })

export const emptyDraft = (): GroupDraft => ({ name: '', description: '', isKv: false, endpointId: '', vault: '', rows: [newRow()] })

export function draftFromGroup(g: VariableGroup): GroupDraft {
  const pd = (g as VariableGroup & { providerData?: { serviceEndpointId?: string; vault?: string } }).providerData
  const isKv = g.type === 'AzureKeyVault'
  const rows = Object.entries(g.variables ?? {}).map(([name, v]) => {
    const raw = v as RawVar
    return newRow({ name, value: raw.isSecret ? '' : (raw.value ?? ''), isSecret: !!raw.isSecret || isKv, keepSecret: !!raw.isSecret && !isKv })
  })
  return { name: g.name, description: g.description ?? '', isKv, endpointId: pd?.serviceEndpointId ?? '', vault: pd?.vault ?? '', rows: rows.length ? rows : isKv ? [] : [newRow()] }
}

/** Cópia para "Clonar": segredos não vêm da API, então ficam vazios para o usuário preencher. */
export function cloneDraft(g: VariableGroup): GroupDraft {
  const d = draftFromGroup(g)
  return { ...d, name: `${g.name} - Clone`, rows: d.rows.map((r) => ({ ...r, key: ++rowSeq, keepSecret: false })) }
}

export function GroupPage({ org, project, groupId, template, onBack, onOpen, onClone }: { org: string; project: string; groupId: number | null; template: GroupDraft | null; onBack: () => void; onOpen: (id: number) => void; onClone: (g: VariableGroup) => void }) {
  const group = useVariableGroup(org, project, groupId ?? undefined)
  if (groupId !== null && group.isLoading) return <Loading label="Carregando grupo…" />
  if (groupId !== null && group.isError) return <ErrorBox error={group.error} onRetry={() => group.refetch()} />
  if (groupId !== null && !group.data) return <Empty title="Grupo de variáveis não encontrado" />
  return <GroupEditor key={`${groupId ?? 'new'}`} org={org} project={project} group={group.data ?? null} initial={group.data ? draftFromGroup(group.data) : (template ?? emptyDraft())} fromClone={groupId === null && !!template} onBack={onBack} onOpen={onOpen} onClone={onClone} />
}

function GroupEditor({ org, project, group, initial, fromClone, onBack, onOpen, onClone }: { org: string; project: string; group: VariableGroup | null; initial: GroupDraft; fromClone: boolean; onBack: () => void; onOpen: (id: number) => void; onClone: (g: VariableGroup) => void }) {
  const qc = useQueryClient()
  const proj = useProject(org, project)
  const [d, setD] = useState<GroupDraft>(initial)
  const [note, setNote] = useState<{ kind: 'ok' | 'err'; text: string } | null>(fromClone ? { kind: 'ok', text: 'Cópia pronta: ajuste o nome, preencha os segredos e clique em Salvar.' } : null)
  const [panel, setPanel] = useState<'security' | 'perms' | 'checks' | 'delete' | null>(null)
  const set = (p: Partial<GroupDraft>) => setD((x) => ({ ...x, ...p }))
  const setRow = (i: number, p: Partial<VarRow>) => set({ rows: d.rows.map((r, j) => (j === i ? { ...r, ...p } : r)) })
  const id = group?.id ?? null

  const endpoints = useQuery({
    queryKey: [org, project, 'library', 'kv-endpoints'],
    enabled: d.isKv,
    queryFn: () => adoList<{ id: string; name: string }>({ org, path: `${seg(project)}/_apis/serviceendpoint/endpoints`, query: { type: 'azurerm' }, apiVersion: '7.1' })
  })

  const refresh = () => qc.invalidateQueries({ queryKey: [org, project, 'library'] })

  const save = useMutation({
    mutationFn: async () => {
      const name = d.name.trim()
      if (!name) throw new Error('Informe o nome do grupo.')
      const names = d.rows.map((r) => r.name.trim()).filter(Boolean)
      if (new Set(names.map((n) => n.toLowerCase())).size !== names.length) throw new Error('Há variáveis com o mesmo nome.')
      if (d.isKv && (!d.endpointId || !d.vault.trim())) throw new Error('Escolha a conexão de serviço e informe o Key Vault.')
      const variables: Record<string, Record<string, unknown>> = {}
      for (const r of d.rows) {
        const n = r.name.trim()
        if (!n) continue
        if (d.isKv) variables[n] = { enabled: true, isSecret: true, value: null, contentType: '', expires: null }
        else variables[n] = r.isSecret && r.keepSecret ? { value: null, isSecret: true } : { value: r.value, isSecret: r.isSecret }
      }
      const refs = ((group?.variableGroupProjectReferences ?? []) as Record<string, unknown>[]).map((r) => ({ ...r, name, description: d.description }))
      const body = {
        ...(group ?? {}),
        name,
        description: d.description,
        type: d.isKv ? 'AzureKeyVault' : 'Vsts',
        providerData: d.isKv ? { serviceEndpointId: d.endpointId, vault: d.vault.trim() } : undefined,
        variables,
        variableGroupProjectReferences: refs.length ? refs : [{ name, description: d.description, projectReference: { id: proj.data?.id, name: project } }]
      }
      return group
        ? ado<VariableGroup>({ org, path: `${seg(project)}/_apis/distributedtask/variablegroups/${group.id}`, method: 'PUT', body, apiVersion: AV })
        : ado<VariableGroup>({ org, path: `${seg(project)}/_apis/distributedtask/variablegroups`, method: 'POST', body, apiVersion: AV })
    },
    onSuccess: (g) => {
      refresh()
      if (!group && g?.id) onOpen(g.id)
      else {
        if (g?.variables) setD(draftFromGroup(g))
        setNote({ kind: 'ok', text: 'Grupo salvo.' })
      }
    },
    onError: (e) => setNote({ kind: 'err', text: errorText(e) })
  })

  const remove = useMutation({
    mutationFn: () => ado({ org, path: `${seg(project)}/_apis/distributedtask/variablegroups/${group!.id}`, method: 'DELETE', query: { projectIds: proj.data?.id }, apiVersion: AV }),
    onSuccess: () => {
      setPanel(null)
      refresh()
      onBack()
    }
  })

  return (
    <>
      <PageHeader
        variant="entity"
        title={group ? group.name : 'Novo grupo de variáveis'}
        breadcrumb={
          <button type="button" className="inline-flex items-center gap-1 hover:text-fg" onClick={onBack}>
            <AdoIcon name="Back" size={14} /> Library
          </button>
        }
      >
        <div className="flex flex-wrap items-center gap-2 pb-3">
          <Button variant="primary" icon={<AdoIcon name="Save" size={14} />} loading={save.isPending} onClick={() => save.mutate()}>
            Salvar
          </Button>
          <Button icon={<AdoIcon name="Copy" size={14} />} disabled={!group} onClick={() => group && onClone(group)}>
            Clonar
          </Button>
          <Button icon={<AdoIcon name="Lock" size={14} />} disabled={!group} onClick={() => setPanel('security')}>
            Segurança
          </Button>
          <Button icon={<KeyRound className="size-3.5" />} disabled={!group} onClick={() => setPanel('perms')}>
            Permissões de pipeline
          </Button>
          <Button icon={<AdoIcon name="Shield" size={14} />} disabled={!group} onClick={() => setPanel('checks')}>
            Aprovações e checks
          </Button>
          <div className="flex-1" />
          <Button variant="danger" icon={<AdoIcon name="Delete" size={14} />} disabled={!group} onClick={() => setPanel('delete')}>
            Excluir
          </Button>
        </div>
      </PageHeader>
      {note && <InlineNote kind={note.kind}>{note.text}</InlineNote>}
      <div className="flex flex-col gap-4 p-6">
        <Section title="Propriedades">
          <div className="flex flex-col gap-3 p-3">
            <Field label="Nome do grupo de variáveis">
              <Input value={d.name} onChange={(e) => set({ name: e.target.value })} />
            </Field>
            <Field label="Descrição">
              <Textarea value={d.description} onChange={(e) => set({ description: e.target.value })} />
            </Field>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={d.isKv}
                disabled={!!group}
                onChange={(e) => set({ isKv: e.target.checked, rows: e.target.checked ? [] : [newRow()] })}
              />
              Vincular segredos de um Azure Key Vault como variáveis
              {group && <span className="text-[12px] text-muted">(não dá para mudar depois de criado)</span>}
            </label>
            {d.isKv && (
              <div className="grid gap-3 md:grid-cols-2">
                <Field label="Conexão de serviço do Azure">
                  <Select className="w-full" value={d.endpointId} onChange={(e) => set({ endpointId: e.target.value })}>
                    <option value="">{endpoints.isLoading ? 'Carregando…' : 'Escolha uma conexão'}</option>
                    {(endpoints.data ?? []).map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Nome do Key Vault">
                  <Input value={d.vault} onChange={(e) => set({ vault: e.target.value })} />
                </Field>
              </div>
            )}
            {endpoints.isError && <ErrorBox className="mx-0" error={endpoints.error} />}
          </div>
        </Section>

        <Section
          title={d.isKv ? 'Segredos' : 'Variáveis'}
          actions={
            <Button size="sm" icon={<AdoIcon name="CalculatorAddition" size={14} />} onClick={() => set({ rows: [...d.rows, newRow({ isSecret: d.isKv })] })}>
              {d.isKv ? 'Adicionar segredo' : 'Adicionar'}
            </Button>
          }
        >
          <div className={d.isKv ? 'grid grid-cols-[1fr_auto] gap-2 border-b border-border px-3 py-1.5 colhead' : 'grid grid-cols-[1fr_1.5fr_auto] gap-2 border-b border-border px-3 py-1.5 colhead'}>
            <span>Nome</span>
            {!d.isKv && <span>Valor</span>}
            <span className="w-16" />
          </div>
          {d.rows.length === 0 && <div className="px-3 py-4 text-muted">{d.isKv ? 'Nenhum segredo vinculado.' : 'Nenhuma variável.'}</div>}
          {d.rows.map((r, i) => (
            <div key={r.key} className={d.isKv ? 'grid grid-cols-[1fr_auto] items-center gap-2 border-b border-border px-3 py-1.5' : 'grid grid-cols-[1fr_1.5fr_auto] items-center gap-2 border-b border-border px-3 py-1.5'}>
              <Input value={r.name} aria-label="Nome da variável" onChange={(e) => setRow(i, { name: e.target.value })} />
              {!d.isKv && (
                <Input
                  type={r.isSecret ? 'password' : 'text'}
                  value={r.value}
                  aria-label="Valor da variável"
                  placeholder={r.isSecret && r.keepSecret ? '•••••• (mantido; digite para substituir)' : undefined}
                  onChange={(e) => setRow(i, { value: e.target.value, keepSecret: false })}
                />
              )}
              <div className="flex w-16 items-center justify-end gap-1">
                {!d.isKv && (
                  <IconButton title={r.isSecret ? 'Variável secreta (clique para tornar pública)' : 'Tornar secreta'} aria-pressed={r.isSecret} onClick={() => setRow(i, { isSecret: !r.isSecret, value: '', keepSecret: false })}>
                    <AdoIcon name="Lock" size={14} className={r.isSecret ? 'text-fg' : 'opacity-40'} />
                  </IconButton>
                )}
                <IconButton title="Remover variável" onClick={() => set({ rows: d.rows.filter((_, j) => j !== i) })}>
                  <AdoIcon name="Delete" size={14} />
                </IconButton>
              </div>
            </div>
          ))}
        </Section>
      </div>

      {group && panel === 'security' && <SecurityModal org={org} project={project} resourceType="variablegroup" resourceId={group.id} title={group.name} onClose={() => setPanel(null)} />}
      {group && panel === 'perms' && (
        <Modal open onClose={() => setPanel(null)} title="Permissões de pipeline" width={760} footer={<Button onClick={() => setPanel(null)}>Fechar</Button>}>
          <PipelinePermissions org={org} project={project} resourceType="variablegroup" resourceId={group.id} />
        </Modal>
      )}
      {group && panel === 'checks' && (
        <Modal open onClose={() => setPanel(null)} title="Aprovações e checks" width={900} footer={<Button onClick={() => setPanel(null)}>Fechar</Button>}>
          <ChecksPanel org={org} project={project} resourceType="variablegroup" resourceId={group.id} />
        </Modal>
      )}
      <ConfirmModal
        open={panel === 'delete'}
        title="Excluir grupo de variáveis"
        message={`Excluir "${group?.name ?? ''}"? Pipelines que usam este grupo deixam de funcionar.`}
        confirmLabel="Excluir"
        danger
        pending={remove.isPending}
        error={remove.error}
        onConfirm={() => remove.mutate()}
        onClose={() => setPanel(null)}
      />
    </>
  )
}
