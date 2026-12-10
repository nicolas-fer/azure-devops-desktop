// Aba "Meus": seções recolhíveis (Criadas por mim, Atribuídas a mim, Atribuídas aos meus times)
// e seções personalizadas ("Personalizar exibição"), salvas localmente.
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { SlidersHorizontal } from 'lucide-react'
import { Button, ErrorBox, Field, IconButton, Input, Loading, Modal, Select, cx } from '@/components/ui'
import { AdoIcon } from '@/components/AdoIcon'
import { isMe } from '@/lib/context'
import type { GitPullRequest } from '../repoApi'
import { PrRow } from './PrRow'
import { applySection, sectionOptions, type MineCtx } from './prQueries'
import { KIND_LABEL, STATUS_LABEL, matchesFilters, type DraftFilter, type PrFilters, type PrStatus, type SectionSpec } from './prTypes'

interface Common {
  org: string
  project: string
  me: { id: string; uniqueName: string } | undefined
  showRepo: boolean
  onOpen: (pr: GitPullRequest) => void
}

function Section({
  spec,
  ctx,
  filters,
  collapsed,
  onToggle,
  onRemove,
  common
}: {
  spec: SectionSpec
  ctx: MineCtx
  filters: PrFilters
  collapsed: boolean
  onToggle: () => void
  onRemove?: () => void
  common: Common
}) {
  const q = useQuery(sectionOptions(ctx, spec))
  const rows = applySection(q.data, spec).filter((p) => matchesFilters(p, filters))
  return (
    <section className="border-b border-border">
      <div className="flex h-9 items-center gap-1 bg-surface-2 px-3">
        <button
          type="button"
          aria-expanded={!collapsed}
          onClick={onToggle}
          className="flex min-w-0 flex-1 items-center gap-1.5 text-left text-sm font-semibold"
        >
          {collapsed ? <AdoIcon name="ChevronRight" size={16} /> : <AdoIcon name="ChevronDown" size={16} />}
          <span className="truncate">{spec.title}</span>
          <span className="narrow text-muted">{q.isLoading ? '…' : rows.length}</span>
          {!spec.builtin && (
            <span className="text-[12px] text-muted">
              · {KIND_LABEL[spec.kind]} · {STATUS_LABEL[spec.status]}
            </span>
          )}
        </button>
        {onRemove && (
          <IconButton title={`Remover seção ${spec.title}`} onClick={onRemove}>
            <AdoIcon name="Delete" size={14} />
          </IconButton>
        )}
      </div>
      {!collapsed && (
        <div role="rowgroup">
          {q.isLoading && <Loading />}
          {q.isError && <ErrorBox error={q.error} onRetry={() => q.refetch()} />}
          {!q.isLoading && !q.isError && rows.length === 0 && <div className="px-6 py-4 text-sm text-muted">Nenhuma pull request nesta seção.</div>}
          {rows.map((pr) => (
            <PrRow key={pr.pullRequestId} pr={pr} org={common.org} project={common.project} mine={isMe(common.me, pr.createdBy)} showRepo={common.showRepo} onOpen={common.onOpen} />
          ))}
        </div>
      )}
    </section>
  )
}

function SectionDialog({ open, onClose, onSave }: { open: boolean; onClose: () => void; onSave: (s: SectionSpec) => void }) {
  const [title, setTitle] = useState('')
  const [kind, setKind] = useState<SectionSpec['kind']>('creator')
  const [status, setStatus] = useState<PrStatus>('active')
  const [target, setTarget] = useState('')
  const [tags, setTags] = useState('')
  const [draft, setDraft] = useState<DraftFilter>('todos')
  const save = () => {
    onSave({
      id: 'custom-' + Date.now().toString(36),
      title: title.trim() || KIND_LABEL[kind],
      kind,
      status,
      target: target.trim() || undefined,
      tags: tags.split(/[,;]+/).map((t) => t.trim()).filter(Boolean),
      draft
    })
    setTitle('')
    setTarget('')
    setTags('')
    setDraft('todos')
    onClose()
  }
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Personalizar exibição"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button variant="primary" onClick={save}>
            Adicionar seção
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <p className="text-[12px] text-muted">Crie uma seção própria para a aba Meus. Ela fica salva neste computador.</p>
        <Field label="Nome da seção">
          <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Ex.: Releases pendentes" />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Pull requests">
            <Select className="w-full" value={kind} onChange={(e) => setKind(e.target.value as SectionSpec['kind'])}>
              {(Object.keys(KIND_LABEL) as SectionSpec['kind'][]).map((k) => (
                <option key={k} value={k}>
                  {KIND_LABEL[k]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Status">
            <Select className="w-full" value={status} onChange={(e) => setStatus(e.target.value as PrStatus)}>
              {(Object.keys(STATUS_LABEL) as PrStatus[]).map((s) => (
                <option key={s} value={s}>
                  {STATUS_LABEL[s]}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <Field label="Branch de destino (opcional)">
          <Input value={target} onChange={(e) => setTarget(e.target.value)} placeholder="main" />
        </Field>
        <Field label="Tags (opcional, separadas por vírgula)">
          <Input value={tags} onChange={(e) => setTags(e.target.value)} />
        </Field>
        <Field label="Rascunho">
          <Select className="w-full" value={draft} onChange={(e) => setDraft(e.target.value as DraftFilter)}>
            <option value="todos">Todas</option>
            <option value="rascunho">Só rascunhos</option>
            <option value="normal">Sem rascunhos</option>
          </Select>
        </Field>
      </div>
    </Modal>
  )
}

export function MineSections({
  ctx,
  filters,
  sections,
  collapsed,
  onToggle,
  onAdd,
  onRemove,
  common
}: {
  ctx: MineCtx
  filters: PrFilters
  sections: SectionSpec[]
  collapsed: string[]
  onToggle: (id: string) => void
  onAdd: (s: SectionSpec) => void
  onRemove: (id: string) => void
  common: Common
}) {
  const [dialog, setDialog] = useState(false)
  return (
    <div className={cx('flex flex-col')}>
      <div className="flex items-center justify-end border-b border-border px-6 py-1.5">
        <Button variant="ghost" size="sm" icon={<SlidersHorizontal className="size-3.5" />} onClick={() => setDialog(true)}>
          Personalizar exibição
        </Button>
      </div>
      {sections.map((s) => (
        <Section
          key={s.id}
          spec={s}
          ctx={ctx}
          filters={filters}
          collapsed={collapsed.includes(s.id)}
          onToggle={() => onToggle(s.id)}
          onRemove={s.builtin ? undefined : () => onRemove(s.id)}
          common={common}
        />
      ))}
      <SectionDialog open={dialog} onClose={() => setDialog(false)} onSave={onAdd} />
    </div>
  )
}
