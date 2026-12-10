import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ado, seg } from '@/lib/api'
import { useScope } from '@/lib/context'
import { Button, ErrorBox, Input, Loading, PageHeader, Section } from '@/components/ui'
import { errMsg } from './shared'

interface RetentionRange {
  min: number
  max: number
  value: number
}

interface Retention {
  purgeArtifacts: RetentionRange
  purgePullRequestRuns: RetentionRange
  purgeRuns: RetentionRange
  retainRunsPerProtectedBranch: RetentionRange
}

interface GeneralSettings {
  disableClassicPipelineCreation?: boolean
  disableClassicBuildPipelineCreation?: boolean
  disableClassicReleasePipelineCreation?: boolean
  forkProtectionEnabled?: boolean
  buildsEnabledForForks?: boolean
  enforceJobAuthScope?: boolean
  enforceJobAuthScopeForReleases?: boolean
  enforceSettableVar?: boolean
  statusBadgesArePrivate?: boolean
  isCommentRequiredForPullRequest?: boolean
  [key: string]: boolean | undefined
}

const RETENTION_LABELS: { key: keyof Retention; label: string; unit: string; description: string }[] = [
  { key: 'purgeArtifacts', label: 'Dias para manter artefatos', unit: 'dias', description: 'Artefatos mais antigos que este prazo são removidos.' },
  { key: 'purgeRuns', label: 'Dias para manter execuções', unit: 'dias', description: 'Execuções e seus dados são removidos após este prazo.' },
  { key: 'purgePullRequestRuns', label: 'Dias para manter execuções de pull request', unit: 'dias', description: 'Execuções disparadas por pull request seguem este prazo.' },
  { key: 'retainRunsPerProtectedBranch', label: 'Execuções recentes por pipeline', unit: 'execuções', description: 'Quantidade de execuções recentes mantidas por branch protegida de cada pipeline.' }
]

const GENERAL_LABELS: { key: keyof GeneralSettings; label: string; description: string }[] = [
  { key: 'disableClassicBuildPipelineCreation', label: 'Desabilitar criação de pipelines de build clássicos', description: 'Impede novos pipelines clássicos de build neste projeto.' },
  { key: 'disableClassicReleasePipelineCreation', label: 'Desabilitar criação de pipelines de release clássicos', description: 'Impede novos pipelines clássicos de release neste projeto.' },
  { key: 'disableClassicPipelineCreation', label: 'Desabilitar criação de pipelines clássicos', description: 'Bloqueia a criação de pipelines clássicos em geral.' },
  { key: 'enforceJobAuthScope', label: 'Limitar o escopo de autorização do job ao projeto atual', description: 'Pipelines que não são de release só acessam recursos deste projeto.' },
  { key: 'enforceJobAuthScopeForReleases', label: 'Limitar o escopo de autorização do job em releases', description: 'Releases só acessam recursos deste projeto.' },
  { key: 'forkProtectionEnabled', label: 'Proteger o acesso a repositórios em pipelines YAML', description: 'Restringe o token de pipelines disparados a partir de forks.' },
  { key: 'buildsEnabledForForks', label: 'Habilitar execuções para forks', description: 'Permite que pull requests de forks enfileirem pipelines.' },
  { key: 'enforceSettableVar', label: 'Limitar variáveis que podem ser definidas na fila', description: 'Só variáveis marcadas como definíveis em tempo de fila podem ser alteradas.' },
  { key: 'statusBadgesArePrivate', label: 'Tornar badges de status privados', description: 'O badge de status do pipeline exige autenticação.' },
  { key: 'isCommentRequiredForPullRequest', label: 'Exigir comentário em pull requests', description: 'Comentários de validação de build em pull requests passam a ser obrigatórios.' }
]

export function Pipelines() {
  const { org, project } = useScope()
  const qc = useQueryClient()
  const retention = useQuery({
    queryKey: ['ps', org, project, 'retention'],
    queryFn: () => ado<Retention>({ org, path: `${seg(project)}/_apis/build/retention` })
  })
  const general = useQuery({
    queryKey: ['ps', org, project, 'general-settings'],
    queryFn: () => ado<GeneralSettings>({ org, path: `${seg(project)}/_apis/build/generalsettings` })
  })
  const [ret, setRet] = useState<Retention | null>(null)
  const [gen, setGen] = useState<GeneralSettings | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (retention.data) setRet(retention.data)
  }, [retention.data])
  useEffect(() => {
    if (general.data) setGen(general.data)
  }, [general.data])

  const save = useMutation({
    mutationFn: async () => {
      if (ret) await ado({ org, method: 'PUT', path: `${seg(project)}/_apis/build/retention`, body: ret })
      if (gen) await ado({ org, method: 'PUT', path: `${seg(project)}/_apis/build/generalsettings`, body: gen })
    },
    onSuccess: async () => {
      setError(null)
      await qc.invalidateQueries({ queryKey: ['ps', org, project, 'retention'] })
      await qc.invalidateQueries({ queryKey: ['ps', org, project, 'general-settings'] })
    },
    onError: (e) => setError(errMsg(e))
  })

  return (
    <>
      <PageHeader title="Pipelines" subtitle="Retenção e configurações gerais" breadcrumb={<span>Configurações do projeto · {project}</span>}>
        <Button variant="primary" loading={save.isPending} disabled={!ret && !gen} onClick={() => save.mutate()}>
          Salvar
        </Button>
      </PageHeader>
      <div className="flex flex-col gap-4 p-6">
        {error && <ErrorBox error={error} />}
        <Section title="Retenção">
          {retention.isLoading && <Loading />}
          {retention.isError && <ErrorBox error={retention.error} onRetry={() => retention.refetch()} />}
          {ret && (
            <ul className="divide-y divide-border">
              {RETENTION_LABELS.map((r) => {
                const v = ret[r.key]
                return (
                  <li key={r.key} className="flex items-center gap-4 px-3 py-3 text-sm">
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold">{r.label}</div>
                      <div className="text-[12px] text-muted">{r.description} Mínimo {v?.min}, máximo {v?.max}.</div>
                    </div>
                    <Input
                      className="w-28"
                      type="number"
                      min={v?.min}
                      max={v?.max}
                      value={v?.value ?? ''}
                      onChange={(e) => setRet({ ...ret, [r.key]: { ...v, value: Number(e.target.value) } })}
                    />
                    <span className="w-20 text-muted">{r.unit}</span>
                  </li>
                )
              })}
            </ul>
          )}
        </Section>
        <Section title="Configurações gerais">
          {general.isLoading && <Loading />}
          {general.isError && <ErrorBox error={general.error} onRetry={() => general.refetch()} />}
          {gen && (
            <ul className="divide-y divide-border">
              {GENERAL_LABELS.map((g) => (
                <li key={g.key} className="flex items-start gap-3 px-3 py-3 text-sm">
                  <input
                    type="checkbox"
                    className="mt-1"
                    checked={!!gen[g.key]}
                    onChange={(e) => setGen({ ...gen, [g.key]: e.target.checked })}
                  />
                  <div>
                    <div className="font-semibold">{g.label}</div>
                    <div className="text-[12px] text-muted">{g.description}</div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Section>
      </div>
    </>
  )
}
