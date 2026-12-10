// Diálogo "Triggers": mostra os gatilhos da definição. Em YAML, os gatilhos ficam no arquivo; a edição completa é no portal.
import { Button, Empty, Modal } from '@/components/ui'
import { openExternal, webUrl } from '@/lib/api'
import { useScope } from '@/lib/context'
import type { BuildDefinition } from '@/features/pipelines/types'

interface TriggerItem {
  triggerType?: string
  branchFilters?: string[]
  pathFilters?: string[]
  settingsSourceType?: number
}

const TRIGGER_LABEL: Record<string, string> = {
  continuousIntegration: 'Integração contínua (CI)',
  batchedContinuousIntegration: 'Integração contínua em lote',
  pullRequest: 'Validação de pull request',
  schedule: 'Agendamento',
  buildCompletion: 'Conclusão de build'
}

export function TriggersDialog({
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
  const triggers: TriggerItem[] = (def as (BuildDefinition & { triggers?: TriggerItem[] }) | undefined)?.triggers ?? []
  const yamlFile = def?.process?.yamlFilename

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Triggers"
      width={600}
      footer={
        <>
          <Button onClick={() => openExternal(webUrl(org, `${project}/_build?definitionId=${id}`))}>Abrir no portal</Button>
          <Button variant="primary" onClick={onClose}>
            Fechar
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3 text-[13px]">
        <p className="text-fg opacity-80">
          Os gatilhos de pipelines YAML ficam no próprio arquivo{yamlFile ? ` (${yamlFile})` : ''}, nas seções trigger, pr e schedules. Para mudar um gatilho, edite o
          arquivo nesta tela e salve. A configuração completa fica no portal.
        </p>
        {triggers.length === 0 && <Empty title="Nenhum gatilho configurado" />}
        {triggers.map((t, i) => (
          <div key={i} className="rounded-sm border border-border p-3">
            <div className="font-semibold text-fg">{TRIGGER_LABEL[t.triggerType ?? ''] ?? t.triggerType ?? 'Gatilho'}</div>
            <div className="mt-1 text-[12px] text-fg opacity-80">Origem: {t.settingsSourceType === 2 ? 'arquivo YAML' : 'definição'}</div>
            {!!t.branchFilters?.length && <div className="mt-1 text-[12px] text-fg opacity-80">Branches: {t.branchFilters.join(', ')}</div>}
            {!!t.pathFilters?.length && <div className="mt-1 text-[12px] text-fg opacity-80">Caminhos: {t.pathFilters.join(', ')}</div>}
          </div>
        ))}
      </div>
    </Modal>
  )
}
