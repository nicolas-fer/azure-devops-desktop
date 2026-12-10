import { Field, Input, Select } from '@/components/ui'

export const POLICY = {
  minReviewers: 'fa4e907d-c16b-4a4c-9dfa-4906e5d171dd',
  workItem: '40e92b44-2fe1-4dd6-b3d8-74a9bb12b0ea',
  comments: 'c6a1889d-b943-4856-b76f-9e46bb6b0df2',
  required: 'fd2167ab-b0be-447a-8ec8-39368250530e',
  build: '0609b952-1397-4640-95ec-e00a01b2c241',
  status: 'cbdc66da-9728-4af8-aada-9a5a32e4a226',
  merge: 'fa4e907d-c16b-4a4c-9dfa-4916e5d171dd'
} as const

export interface PolicyScope {
  repositoryId?: string | null
  refName?: string | null
  matchKind?: string
}

export interface PolicySettings {
  scope?: PolicyScope[]
  minimumApproverCount?: number
  creatorVoteCounts?: boolean
  allowDownvotes?: boolean
  resetOnSourcePush?: boolean
  resetRejectionsOnSourcePush?: boolean
  requireVoteOnLastIteration?: boolean
  allowSquash?: boolean
  allowRebase?: boolean
  allowRebaseMerge?: boolean
  allowNoFastForward?: boolean
  buildDefinitionId?: number
  displayName?: string
  queueOnSourceUpdateOnly?: boolean
  manualQueueOnly?: boolean
  validDuration?: number
  statusName?: string
  statusGenre?: string
  filenamePatterns?: string[]
  requiredReviewerIds?: string[]
  [key: string]: unknown
}

export function policyKind(typeId: string, displayName?: string): keyof typeof POLICY | 'other' {
  const name = (displayName ?? '').toLowerCase()
  if (typeId === POLICY.minReviewers || name.includes('minimum number of reviewers') || name.includes('revisores mínimos')) return 'minReviewers'
  if (typeId === POLICY.workItem || name.includes('work item')) return 'workItem'
  if (typeId === POLICY.comments || name.includes('comment')) return 'comments'
  if (typeId === POLICY.build || name.includes('build')) return 'build'
  if (typeId === POLICY.status || name.includes('status')) return 'status'
  if (typeId === POLICY.merge || name.includes('merge')) return 'merge'
  if (typeId === POLICY.required || name.includes('reviewer')) return 'required'
  return 'other'
}

function Check({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex items-center gap-2 text-sm">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      {label}
    </label>
  )
}

export function PolicySettingsForm({
  typeId,
  displayName,
  settings,
  onChange,
  buildOptions
}: {
  typeId: string
  displayName?: string
  settings: PolicySettings
  onChange: (next: PolicySettings) => void
  buildOptions?: { id: number; name: string }[]
}) {
  const kind = policyKind(typeId, displayName)
  const set = (patch: Partial<PolicySettings>) => onChange({ ...settings, ...patch })
  return (
    <div className="flex flex-col gap-3">
      {kind === 'minReviewers' && (
        <>
          <Field label="Número mínimo de revisores">
            <Input type="number" min={1} value={settings.minimumApproverCount ?? 1} onChange={(e) => set({ minimumApproverCount: Number(e.target.value) })} />
          </Field>
          <Check label="Permitir que os autores aprovem as próprias alterações" checked={!!settings.creatorVoteCounts} onChange={(v) => set({ creatorVoteCounts: v })} />
          <Check label="Permitir conclusão mesmo com votos de rejeição" checked={!!settings.allowDownvotes} onChange={(v) => set({ allowDownvotes: v })} />
          <Check label="Redefinir votos quando a origem for atualizada" checked={settings.resetOnSourcePush !== false} onChange={(v) => set({ resetOnSourcePush: v })} />
          <Check label="Redefinir rejeições quando a origem for atualizada" checked={!!settings.resetRejectionsOnSourcePush} onChange={(v) => set({ resetRejectionsOnSourcePush: v })} />
          <Check label="Exigir voto na última iteração" checked={!!settings.requireVoteOnLastIteration} onChange={(v) => set({ requireVoteOnLastIteration: v })} />
        </>
      )}
      {kind === 'merge' && (
        <>
          <Check label="Squash" checked={settings.allowSquash !== false} onChange={(v) => set({ allowSquash: v })} />
          <Check label="Rebase e fast-forward" checked={!!settings.allowRebase} onChange={(v) => set({ allowRebase: v })} />
          <Check label="Rebase com merge commit" checked={!!settings.allowRebaseMerge} onChange={(v) => set({ allowRebaseMerge: v })} />
          <Check label="Merge commit (no fast-forward)" checked={settings.allowNoFastForward !== false} onChange={(v) => set({ allowNoFastForward: v })} />
        </>
      )}
      {kind === 'build' && (
        <>
          <Field label="Pipeline de validação">
            <Select className="w-full" value={String(settings.buildDefinitionId ?? '')} onChange={(e) => set({ buildDefinitionId: Number(e.target.value) })}>
              <option value="">Selecione</option>
              {(buildOptions ?? []).map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Nome de exibição">
            <Input value={settings.displayName ?? ''} onChange={(e) => set({ displayName: e.target.value })} />
          </Field>
          <Field label="Validade da build (minutos)">
            <Input type="number" min={0} value={settings.validDuration ?? 720} onChange={(e) => set({ validDuration: Number(e.target.value) })} />
          </Field>
          <Check label="Disparar só quando o código de origem mudar" checked={!!settings.queueOnSourceUpdateOnly} onChange={(v) => set({ queueOnSourceUpdateOnly: v })} />
          <Check label="Somente enfileiramento manual" checked={!!settings.manualQueueOnly} onChange={(v) => set({ manualQueueOnly: v })} />
        </>
      )}
      {kind === 'status' && (
        <>
          <Field label="Nome do status">
            <Input value={settings.statusName ?? ''} onChange={(e) => set({ statusName: e.target.value })} />
          </Field>
          <Field label="Gênero">
            <Input value={settings.statusGenre ?? ''} onChange={(e) => set({ statusGenre: e.target.value })} />
          </Field>
        </>
      )}
      {kind === 'required' && (
        <>
          <Field label="Revisores (ids separados por vírgula)">
            <Input
              value={(settings.requiredReviewerIds ?? []).join(', ')}
              onChange={(e) =>
                set({
                  requiredReviewerIds: e.target.value
                    .split(',')
                    .map((s) => s.trim())
                    .filter(Boolean)
                })
              }
            />
          </Field>
          <Field label="Padrões de arquivo (um por linha, vazio inclui todos)">
            <Input
              value={(settings.filenamePatterns ?? []).join(', ')}
              onChange={(e) =>
                set({
                  filenamePatterns: e.target.value
                    .split(',')
                    .map((s) => s.trim())
                    .filter(Boolean)
                })
              }
            />
          </Field>
          <Field label="Mínimo de aprovações">
            <Input type="number" min={1} value={settings.minimumApproverCount ?? 1} onChange={(e) => set({ minimumApproverCount: Number(e.target.value) })} />
          </Field>
        </>
      )}
      {(kind === 'workItem' || kind === 'comments' || kind === 'other') && (
        <p className="text-sm text-muted">Esta política usa o escopo da branch. Ative ou torne obrigatória ao salvar.</p>
      )}
    </div>
  )
}
