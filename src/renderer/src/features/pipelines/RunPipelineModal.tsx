// Modal "Executar pipeline" no padrão do portal: branch ou tag, commit, parâmetros de template e opções avançadas.
import { useEffect, useMemo, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Field, Input, Loading, Modal, Select, Textarea, Button, ErrorBox } from '@/components/ui'
import { ado, seg } from '@/lib/api'
import { useScope } from '@/lib/context'
import { errorText } from './errors'
import { isSha, shortRef } from './lib'
import { useDefinition, useRepoFile, useRepoRefs } from './queries'
import { RunAdvanced } from './definitionParts/run/RunAdvanced'
import { parseRunYaml, toTemplateValue } from './definitionParts/run/runYaml'
import type { RunParam } from './definitionParts/run/runYaml'

export function RunPipelineModal({
  open,
  definitionId,
  definitionName,
  onClose,
  onStarted
}: {
  open: boolean
  definitionId: number
  definitionName: string
  onClose: () => void
  onStarted: (buildId: number) => void
}) {
  const { org, project } = useScope()
  const qc = useQueryClient()
  const def = useDefinition(org, project, definitionId)
  const repoId = def.data?.repository?.id
  const yamlFile = def.data?.process?.yamlFilename
  const isYaml = !!yamlFile
  const heads = useRepoRefs(org, project, repoId, 'heads')
  const tags = useRepoRefs(org, project, repoId, 'tags')

  const [ref, setRef] = useState('')
  const [commit, setCommit] = useState('')
  const [overrides, setOverrides] = useState<Record<string, string>>({})
  const [custom, setCustom] = useState<{ name: string; value: string }[]>([])
  const [params, setParams] = useState<Record<string, string>>({})
  const [skip, setSkip] = useState<Set<string>>(new Set())
  const [resVals, setResVals] = useState<Record<string, string>>({})
  const [debug, setDebug] = useState(false)

  // Padrão: branch padrão do repositório da definição.
  useEffect(() => {
    if (!ref && def.data) setRef(def.data.repository?.defaultBranch ?? 'refs/heads/main')
  }, [def.data, ref])

  // Variáveis da definição que permitem override.
  const overridable = useMemo(
    () => Object.entries(def.data?.variables ?? {}).filter(([, v]) => v.allowOverride === true),
    [def.data]
  )

  const branchShort = shortRef(ref)
  const isTag = ref.startsWith('refs/tags/')
  // Leitura do YAML só para branches; para tags usa a branch padrão.
  const yamlBranch = isTag ? shortRef(def.data?.repository?.defaultBranch) || 'main' : branchShort
  const yamlQuery = useRepoFile(org, project, repoId, yamlBranch || undefined, isYaml ? yamlFile : undefined)
  const meta = useMemo(() => (yamlQuery.data !== undefined ? parseRunYaml(yamlQuery.data) : undefined), [yamlQuery.data])

  // Parâmetros com o padrão do YAML quando o YAML muda (sem sobrescrever o que o usuário digitou).
  useEffect(() => {
    if (!meta) return
    setParams((p) => {
      const n = { ...p }
      for (const prm of meta.parameters) if (!(prm.name in n)) n[prm.name] = prm.default ?? ''
      return n
    })
  }, [meta])

  const sha = commit.trim()
  const commitInvalid = sha !== '' && !isSha(sha)

  const run = useMutation({
    mutationFn: async () => {
      const varMap: Record<string, string> = {}
      for (const [name, v] of overridable) {
        const val = overrides[name]
        if (val !== undefined && val !== (v.value ?? '')) varMap[name] = val
      }
      for (const c of custom) if (c.name.trim()) varMap[c.name.trim()] = c.value
      if (debug) varMap['system.debug'] = 'true'

      if (isYaml) {
        // Execução de pipeline YAML (runs). O id retornado é o id do build.
        const resources: Record<string, Record<string, Record<string, string>>> = {
          repositories: { self: { refName: ref, ...(sha ? { version: sha } : {}) } }
        }
        for (const res of meta?.resources ?? []) {
          const v = (resVals[`${res.kind}:${res.alias}`] ?? '').trim()
          if (!v) continue
          const bucket = (resources[res.kind] ??= {})
          bucket[res.alias] = res.kind === 'repositories' ? { refName: v } : { version: v }
        }
        const body = {
          resources,
          variables: Object.fromEntries(Object.entries(varMap).map(([k, v]) => [k, { value: v }])),
          templateParameters: Object.fromEntries(
            (meta?.parameters ?? []).map((p) => [p.name, toTemplateValue(p.type, params[p.name] ?? p.default ?? '')])
          ),
          stagesToSkip: [...skip]
        }
        const r = await ado<{ id: number }>({
          org,
          path: `${seg(project)}/_apis/pipelines/${definitionId}/runs`,
          method: 'POST',
          body,
          apiVersion: '7.1-preview.1'
        })
        return r.id
      }
      // Pipeline clássico: build com a branch escolhida e as variáveis informadas.
      const r = await ado<{ id: number }>({
        org,
        path: `${seg(project)}/_apis/build/builds`,
        method: 'POST',
        body: { definition: { id: definitionId }, sourceBranch: ref, parameters: JSON.stringify(varMap) }
      })
      return r.id
    },
    onSuccess: (id) => {
      qc.invalidateQueries({ queryKey: [org, project, 'pipelines'] })
      onStarted(id)
    }
  })

  const refOptions = (
    <>
      <optgroup label="Branches">
        {(heads.data ?? []).map((r) => (
          <option key={r.name} value={r.name}>
            {shortRef(r.name)}
          </option>
        ))}
      </optgroup>
      {(tags.data?.length ?? 0) > 0 && (
        <optgroup label="Tags">
          {(tags.data ?? []).map((r) => (
            <option key={r.name} value={r.name}>
              {shortRef(r.name)}
            </option>
          ))}
        </optgroup>
      )}
    </>
  )

  const footer = (
    <>
      <Button onClick={onClose} disabled={run.isPending}>
        Cancelar
      </Button>
      <Button
        variant="primary"
        loading={run.isPending}
        disabled={!def.data || !ref || commitInvalid}
        onClick={() => run.mutate()}
      >
        Executar
      </Button>
    </>
  )

  return (
    <Modal open={open} onClose={onClose} title={`Executar pipeline · ${definitionName}`} width={640} footer={footer}>
      {def.isLoading && <Loading label="Carregando definição…" />}
      {def.isError && <ErrorBox error={def.error} onRetry={() => def.refetch()} />}
      {def.data && (
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Branch ou tag">
              {heads.isError || tags.isError || !repoId ? (
                <Input value={ref} onChange={(e) => setRef(e.target.value)} placeholder="refs/heads/main" />
              ) : (
                <Select value={ref} onChange={(e) => setRef(e.target.value)} disabled={heads.isLoading}>
                  {!heads.data && <option value={ref}>{shortRef(ref)}</option>}
                  {refOptions}
                </Select>
              )}
            </Field>
            <Field
              label="Commit"
              hint={
                commitInvalid ? (
                  <span className="text-zone-fail">SHA inválido: use os 40 caracteres hexadecimais</span>
                ) : (
                  'Opcional: SHA completo do commit'
                )
              }
            >
              <Input
                value={commit}
                onChange={(e) => setCommit(e.target.value)}
                placeholder="0123456789abcdef0123456789abcdef01234567"
              />
            </Field>
            <Field label="Tipo de pipeline" hint={isYaml ? `YAML: ${yamlFile}` : 'Clássico (sem YAML)'} className="col-span-2">
              <Input value={isYaml ? 'YAML' : 'Clássico'} readOnly />
            </Field>
          </div>

          {isYaml && yamlQuery.isLoading && <Loading label="Lendo parâmetros do YAML…" />}
          {isYaml && yamlQuery.isError && (
            <ErrorBox error={`Não foi possível ler ${yamlFile} em ${yamlBranch}: ${errorText(yamlQuery.error)}`} />
          )}

          {meta && meta.parameters.length > 0 && (
            <section className="flex flex-col gap-2">
              <div className="colhead border-b-2 border-rule-strong pb-1">Parâmetros de template</div>
              {meta.parameters.map((p) => (
                <Field key={p.name} label={p.displayName ?? p.name} hint={p.type}>
                  <ParamField
                    p={p}
                    value={params[p.name] ?? ''}
                    onChange={(v) => setParams({ ...params, [p.name]: v })}
                  />
                </Field>
              ))}
            </section>
          )}

          <RunAdvanced
            overridable={overridable}
            overrides={overrides}
            onOverrides={setOverrides}
            custom={custom}
            onCustom={setCustom}
            isYaml={isYaml}
            stages={meta?.stages ?? []}
            skip={skip}
            onSkip={setSkip}
            resources={meta?.resources ?? []}
            resVals={resVals}
            onResVals={setResVals}
            debug={debug}
            onDebug={setDebug}
          />

          {run.isError && <ErrorBox error={run.error} />}
        </div>
      )}
    </Modal>
  )
}

/** Campo do parâmetro conforme o tipo: boolean → caixa, values → Select, object → texto JSON/YAML, demais → Input. */
function ParamField({ p, value, onChange }: { p: RunParam; value: string; onChange: (v: string) => void }) {
  if (p.type === 'boolean') {
    return (
      <label className="flex h-7 items-center gap-2 text-[13px]">
        <input
          type="checkbox"
          className="accent-accent"
          checked={value === 'true'}
          onChange={(e) => onChange(e.target.checked ? 'true' : 'false')}
        />
        {value === 'true' ? 'true' : 'false'}
      </label>
    )
  }
  if (p.values?.length) {
    return (
      <Select value={value} onChange={(e) => onChange(e.target.value)}>
        {p.values.map((v) => (
          <option key={v} value={v}>
            {v}
          </option>
        ))}
      </Select>
    )
  }
  if (p.type === 'object') {
    return (
      <Textarea
        rows={4}
        className="font-mono text-[12px]"
        value={value}
        placeholder="JSON ou YAML"
        onChange={(e) => onChange(e.target.value)}
      />
    )
  }
  return <Input type={p.type === 'number' ? 'number' : 'text'} value={value} onChange={(e) => onChange(e.target.value)} />
}
