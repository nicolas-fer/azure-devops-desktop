// Diálogo "Variáveis" do pipeline: GET da definição completa, atualiza variables e faz PUT.
// Segredo existente que o usuário não alterou não é reenviado (o valor vem vazio da API).
import { useEffect, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { AdoIcon } from '@/components/AdoIcon'
import { Button, ErrorBox, IconButton, Input, Modal } from '@/components/ui'
import { ado, seg } from '@/lib/api'
import { useScope } from '@/lib/context'
import type { BuildDefinition } from '@/features/pipelines/types'

interface VarRow {
  key: string
  name: string
  value: string
  isSecret: boolean
  allowOverride: boolean
  origSecret: boolean
  touched: boolean
}

const newKey = () => Math.random().toString(36).slice(2)

function toRows(def?: BuildDefinition): VarRow[] {
  return Object.entries(def?.variables ?? {}).map(([name, v]) => ({
    key: name,
    name,
    value: v.value ?? '',
    isSecret: !!v.isSecret,
    allowOverride: !!v.allowOverride,
    origSecret: !!v.isSecret,
    touched: false
  }))
}

export function VariablesDialog({
  open,
  onClose,
  id,
  def
}: {
  open: boolean
  onClose: () => void
  id: number
  def?: BuildDefinition
}) {
  const { org, project } = useScope()
  const qc = useQueryClient()
  const [rows, setRows] = useState<VarRow[]>([])

  useEffect(() => {
    if (open) setRows(toRows(def))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const names = rows.map((r) => r.name.trim())
  const invalid = rows.some((r) => !r.name.trim()) || new Set(names).size !== names.length

  const update = (key: string, patch: Partial<VarRow>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)))

  const save = useMutation({
    mutationFn: async () => {
      const path = `${seg(project)}/_apis/build/definitions/${id}`
      const current = await ado<BuildDefinition>({ org, path })
      const variables: Record<string, { value?: string; isSecret?: boolean; allowOverride?: boolean }> = {}
      for (const r of rows) {
        const keepSecret = r.isSecret && r.origSecret && !r.touched
        variables[r.name.trim()] = keepSecret
          ? { isSecret: true, allowOverride: r.allowOverride }
          : { value: r.value, isSecret: r.isSecret, allowOverride: r.allowOverride }
      }
      await ado({ org, path, method: 'PUT', body: { ...current, variables } })
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: [org, project, 'pipelines', 'definition', id] })
      onClose()
    }
  })

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Variáveis"
      width={760}
      footer={
        <>
          <Button onClick={onClose} disabled={save.isPending}>
            Cancelar
          </Button>
          <Button variant="primary" loading={save.isPending} disabled={invalid} onClick={() => save.mutate()}>
            Salvar
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <div className="grid grid-cols-[1fr_1.4fr_72px_150px_32px] items-end gap-2 text-[12px] font-semibold text-fg">
          <span>Nome</span>
          <span>Valor</span>
          <span>Secreto</span>
          <span>Permitir que os usuários substituam este valor ao executar este pipeline</span>
          <span />
        </div>
        {rows.length === 0 && <p className="text-[12px] text-muted">Nenhuma variável definida.</p>}
        {rows.map((r) => {
          const hiddenSecret = r.isSecret && r.origSecret && !r.touched
          return (
            <div key={r.key} className="grid grid-cols-[1fr_1.4fr_72px_150px_32px] items-center gap-2">
              <Input value={r.name} onChange={(e) => update(r.key, { name: e.target.value })} />
              <Input
                type={r.isSecret ? 'password' : 'text'}
                value={r.value}
                placeholder={hiddenSecret ? 'Valor oculto (mantido)' : ''}
                onChange={(e) => update(r.key, { value: e.target.value, touched: true })}
              />
              <label className="flex justify-center">
                <input type="checkbox" className="size-4" checked={r.isSecret} onChange={(e) => update(r.key, { isSecret: e.target.checked })} />
              </label>
              <label className="flex justify-center">
                <input type="checkbox" className="size-4" checked={r.allowOverride} onChange={(e) => update(r.key, { allowOverride: e.target.checked })} />
              </label>
              <IconButton title="Remover variável" onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))}>
                <AdoIcon name="Delete" className="size-3.5" />
              </IconButton>
            </div>
          )
        })}
        <div>
          <Button
            size="sm"
            icon={<AdoIcon name="CalculatorAddition" className="size-3.5" />}
            onClick={() => setRows((rs) => [...rs, { key: newKey(), name: '', value: '', isSecret: false, allowOverride: false, origSecret: false, touched: true }])}
          >
            Adicionar variável
          </Button>
        </div>
        {invalid && <p className="text-[12px] font-semibold text-fail-ink">Informe um nome e use nomes diferentes para cada variável.</p>}
        {save.isError && <ErrorBox error={save.error} />}
      </div>
    </Modal>
  )
}
