// Criar release: gatilho de cada stage (automático → manual), versão de cada artefato e descrição.
import { useEffect, useMemo, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Button, ErrorBox, Field, Input, Loading, Modal, Select } from '@/components/ui'
import { ado } from '@/lib/api'
import { useArtifactVersions, useFullDefinition } from './hooks'
import { artifactInfo, triggersOnRelease, vsrmPath } from './model'

export function CreateRelease({
  org,
  project,
  definitionId,
  definitionName,
  onClose,
  onCreated
}: {
  org: string
  project: string
  definitionId: number
  definitionName: string
  onClose: () => void
  onCreated: (id: number) => void
}) {
  const qc = useQueryClient()
  const def = useFullDefinition(org, project, definitionId)
  const versions = useArtifactVersions(org, project, definitionId)
  const [description, setDescription] = useState('')
  const [picked, setPicked] = useState<Record<string, string>>({})
  const [manual, setManual] = useState<Set<string>>(new Set())

  // Versão padrão de cada artefato assim que a lista chega.
  useEffect(() => {
    if (!versions.data) return
    setPicked((p) => {
      const n = { ...p }
      for (const v of versions.data) if (n[v.alias] === undefined && v.defaultVersion) n[v.alias] = v.defaultVersion.id
      return n
    })
  }, [versions.data])

  const autoStages = useMemo(() => (def.data?.environments ?? []).filter((e) => triggersOnRelease(e.conditions)), [def.data])

  const create = useMutation({
    mutationFn: async () => {
      const artifacts = (versions.data ?? [])
        .map((v) => {
          const sel = picked[v.alias]
          const ver = (v.versions ?? []).find((x) => x.id === sel) ?? (v.defaultVersion?.id === sel ? v.defaultVersion : undefined)
          return ver ? { alias: v.alias, instanceReference: { id: ver.id, name: ver.name } } : null
        })
        .filter((x): x is NonNullable<typeof x> => !!x)
      return ado<{ id: number }>({
        org,
        host: 'vsrm',
        path: vsrmPath(project, 'releases'),
        method: 'POST',
        body: { definitionId, description, isDraft: false, reason: 'manual', manualEnvironments: [...manual], artifacts }
      })
    },
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: [org, project, 'releases'] })
      onCreated(r.id)
    }
  })

  const missing = (versions.data ?? []).some((v) => !picked[v.alias])
  const loading = def.isLoading || versions.isLoading

  return (
    <Modal
      open
      onClose={onClose}
      title={`Criar release · ${definitionName}`}
      width={640}
      footer={
        <>
          <Button onClick={onClose} disabled={create.isPending}>Cancelar</Button>
          <Button variant="primary" loading={create.isPending} disabled={loading || missing || !def.data} onClick={() => create.mutate()}>
            Criar
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4 text-sm">
        {loading && <Loading label="Lendo stages e artefatos da definição…" />}
        {def.isError && <ErrorBox className="mx-0" error={def.error} />}
        {versions.isError && <ErrorBox className="mx-0" error={versions.error} />}

        {autoStages.length > 0 && (
          <div>
            <div className="text-base font-semibold mb-1 border-b border-border pb-1">Stages (gatilho)</div>
            {autoStages.map((e) => (
              <div key={e.id} className="flex items-center gap-3 border-b border-border py-1.5">
                <span className="min-w-0 flex-1 truncate">{e.name}</span>
                <Select
                  aria-label={`Gatilho do stage ${e.name}`}
                  value={manual.has(e.name) ? 'manual' : 'auto'}
                  onChange={(ev) =>
                    setManual((s) => {
                      const n = new Set(s)
                      if (ev.target.value === 'manual') n.add(e.name)
                      else n.delete(e.name)
                      return n
                    })
                  }
                >
                  <option value="auto">Automático</option>
                  <option value="manual">Manual</option>
                </Select>
              </div>
            ))}
          </div>
        )}

        {(versions.data ?? []).length > 0 && (
          <div>
            <div className="text-base font-semibold mb-1 border-b border-border pb-1">Artefatos</div>
            {(versions.data ?? []).map((v) => {
              const art = (def.data?.artifacts ?? []).find((a) => a.alias === v.alias)
              const src = art ? artifactInfo(art).source : ''
              return (
                <div key={v.alias} className="flex items-center gap-3 border-b border-border py-1.5">
                  <span className="w-44 min-w-0 shrink-0 truncate" title={src}>
                    <b>{v.alias}</b>
                    {src && <span className="block truncate text-[12px] text-muted">{src}</span>}
                  </span>
                  {v.errorMessage ? (
                    <span className="text-[12px] text-fail-ink">{v.errorMessage}</span>
                  ) : (
                    <Select
                      aria-label={`Versão do artefato ${v.alias}`}
                      className="w-full"
                      value={picked[v.alias] ?? ''}
                      onChange={(ev) => setPicked((p) => ({ ...p, [v.alias]: ev.target.value }))}
                    >
                      {!(v.versions ?? []).some((x) => x.id === v.defaultVersion?.id) && v.defaultVersion && <option value={v.defaultVersion.id}>{v.defaultVersion.name}</option>}
                      {(v.versions ?? []).map((x) => (
                        <option key={x.id} value={x.id}>{x.name}</option>
                      ))}
                    </Select>
                  )}
                </div>
              )
            })}
          </div>
        )}

        <Field label="Descrição da release (opcional)">
          <Input value={description} onChange={(e) => setDescription(e.target.value)} />
        </Field>
        {create.isError && <ErrorBox className="mx-0" error={create.error} />}
      </div>
    </Modal>
  )
}
