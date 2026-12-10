import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ado, seg } from '@/lib/api'
import { useScope } from '@/lib/context'
import { Button, ErrorBox, Field, Input, Loading, PageHeader, Section } from '@/components/ui'
import { errMsg } from './shared'

interface EnvPolicy {
  daysToKeep: number
  releasesToKeep: number
  retainBuild: boolean
}

interface ReleaseSettings {
  retentionSettings: {
    daysToKeepDeletedReleases?: number
    defaultEnvironmentRetentionPolicy: EnvPolicy
    maximumEnvironmentRetentionPolicy: EnvPolicy
  }
}

function PolicyFields({ title, value, onChange }: { title: string; value: EnvPolicy; onChange: (v: EnvPolicy) => void }) {
  return (
    <Section title={title}>
      <div className="grid gap-3 p-3 md:grid-cols-3">
        <Field label="Dias para reter">
          <Input type="number" min={0} value={value.daysToKeep} onChange={(e) => onChange({ ...value, daysToKeep: Number(e.target.value) })} />
        </Field>
        <Field label="Mínimo de releases">
          <Input type="number" min={0} value={value.releasesToKeep} onChange={(e) => onChange({ ...value, releasesToKeep: Number(e.target.value) })} />
        </Field>
        <Field label="Reter build">
          <label className="flex h-7 items-center gap-2 text-sm">
            <input type="checkbox" checked={value.retainBuild} onChange={(e) => onChange({ ...value, retainBuild: e.target.checked })} />
            Manter a build vinculada
          </label>
        </Field>
      </div>
    </Section>
  )
}

export function ReleaseRetention() {
  const { org, project } = useScope()
  const qc = useQueryClient()
  const q = useQuery({
    queryKey: ['ps', org, project, 'release-settings'],
    queryFn: () => ado<ReleaseSettings>({ org, host: 'vsrm', path: `${seg(project)}/_apis/release/releasesettings` })
  })
  const [draft, setDraft] = useState<ReleaseSettings | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    if (q.data) setDraft(q.data)
  }, [q.data])

  const save = useMutation({
    mutationFn: () => ado({ org, host: 'vsrm', method: 'PUT', path: `${seg(project)}/_apis/release/releasesettings`, body: draft }),
    onSuccess: () => {
      setError(null)
      qc.invalidateQueries({ queryKey: ['ps', org, project, 'release-settings'] })
    },
    onError: (e) => setError(errMsg(e))
  })

  const ret = draft?.retentionSettings

  return (
    <>
      <PageHeader title="Retenção de releases" breadcrumb={<span>Configurações do projeto · {project}</span>}>
        <Button variant="primary" loading={save.isPending} disabled={!draft} onClick={() => save.mutate()}>
          Salvar
        </Button>
      </PageHeader>
      <div className="flex flex-col gap-4 p-6">
        {q.isLoading && <Loading />}
        {q.isError && <ErrorBox error={q.error} onRetry={() => q.refetch()} />}
        {error && <ErrorBox error={error} />}
        {ret && (
          <>
            <PolicyFields
              title="Política máxima"
              value={ret.maximumEnvironmentRetentionPolicy}
              onChange={(maximumEnvironmentRetentionPolicy) =>
                setDraft({ ...draft!, retentionSettings: { ...ret, maximumEnvironmentRetentionPolicy } })
              }
            />
            <PolicyFields
              title="Política padrão"
              value={ret.defaultEnvironmentRetentionPolicy}
              onChange={(defaultEnvironmentRetentionPolicy) =>
                setDraft({ ...draft!, retentionSettings: { ...ret, defaultEnvironmentRetentionPolicy } })
              }
            />
          </>
        )}
      </div>
    </>
  )
}
