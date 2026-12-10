// Diálogos do menu "…": retenções da execução e YAML completo.
import { useQuery } from '@tanstack/react-query'
import { Download } from 'lucide-react'
import { Button, Code, ErrorBox, Loading, Modal } from '@/components/ui'
import { ado, adoList, seg } from '@/lib/api'
import { formatDate } from '@/components/ui'
import type { Build } from '../types'
import { copyText, downloadText } from './util'
import { useState } from 'react'

interface Lease {
  leaseId: number
  ownerId?: string
  runId?: number
  definitionId?: number
  validUntil?: string
  createdOn?: string
  protectPipeline?: boolean
}

export function RetentionsModal({ open, onClose, org, project, build }: { open: boolean; onClose: () => void; org: string; project: string; build: Build }) {
  const leases = useQuery({
    queryKey: [org, project, 'pipelines', 'leases', build.id],
    enabled: open && !!build.definition,
    queryFn: () =>
      adoList<Lease>({ org, path: `${seg(project)}/_apis/build/retention/leases`, query: { definitionId: build.definition!.id, runId: build.id } })
  })
  return (
    <Modal open={open} onClose={onClose} title="Retenções desta execução" width={640} footer={<Button onClick={onClose}>Fechar</Button>}>
      <div className="flex flex-col gap-3 text-sm">
        <div>
          Retida manualmente: <b>{build.keepForever ? 'sim' : 'não'}</b>
          {build.retainedByRelease ? ' · retida por uma release' : ''}
        </div>
        {leases.isLoading && <Loading label="Carregando retenções…" />}
        {leases.isError && <ErrorBox className="mx-0" error={leases.error} onRetry={() => leases.refetch()} />}
        {leases.data && leases.data.length === 0 && <div className="text-muted">Nenhuma retenção (lease) registrada.</div>}
        {leases.data && leases.data.length > 0 && (
          <table className="w-full text-[13px]">
            <thead>
              <tr className="text-left text-[12px] text-muted">
                <th className="py-1 font-medium">Dono</th>
                <th className="py-1 font-medium">Criada em</th>
                <th className="py-1 font-medium">Válida até</th>
                <th className="py-1 font-medium">Protege o pipeline</th>
              </tr>
            </thead>
            <tbody>
              {leases.data.map((l) => (
                <tr key={l.leaseId} className="border-t border-border">
                  <td className="py-1.5">{l.ownerId ?? '—'}</td>
                  <td className="py-1.5">{l.createdOn ? formatDate(l.createdOn) : '—'}</td>
                  <td className="py-1.5">{l.validUntil ? formatDate(l.validUntil) : '—'}</td>
                  <td className="py-1.5">{l.protectPipeline ? 'Sim' : 'Não'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </Modal>
  )
}

/** YAML completo (com templates expandidos) via pré-visualização do pipeline na mesma branch e commit. */
export function YamlModal({ open, onClose, org, project, build }: { open: boolean; onClose: () => void; org: string; project: string; build: Build }) {
  const [copied, setCopied] = useState(false)
  const yaml = useQuery({
    queryKey: [org, project, 'pipelines', 'full-yaml', build.id],
    enabled: open && !!build.definition,
    retry: false,
    queryFn: async () => {
      const r = await ado<{ finalYaml?: string }>({
        org,
        path: `${seg(project)}/_apis/pipelines/${build.definition!.id}/preview`,
        method: 'POST',
        body: {
          previewRun: true,
          resources: { repositories: { self: { refName: build.sourceBranch, version: build.sourceVersion } } }
        },
        apiVersion: '7.1'
      })
      return r?.finalYaml ?? ''
    }
  })
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="YAML completo da execução"
      width={820}
      footer={
        <>
          <Button
            disabled={!yaml.data}
            onClick={async () => {
              if (await copyText(yaml.data ?? '')) {
                setCopied(true)
                setTimeout(() => setCopied(false), 1500)
              }
            }}
          >
            {copied ? 'Copiado' : 'Copiar'}
          </Button>
          <Button icon={<Download className="size-3.5" />} disabled={!yaml.data} onClick={() => downloadText(`${build.definition?.name ?? 'pipeline'}-${build.buildNumber}.yml`, yaml.data ?? '', 'text/yaml')}>
            Baixar
          </Button>
          <Button onClick={onClose}>Fechar</Button>
        </>
      }
    >
      {yaml.isLoading && <Loading label="Expandindo o YAML…" />}
      {yaml.isError && <ErrorBox className="mx-0" error={yaml.error} onRetry={() => yaml.refetch()} />}
      {yaml.data !== undefined && !yaml.isError && (
        yaml.data ? (
          <pre className="max-h-[60vh] overflow-auto bg-surface-2 p-3 font-mono text-[12px] whitespace-pre">{yaml.data}</pre>
        ) : (
          <div className="text-muted">
            O pipeline não devolveu YAML (pode ser um pipeline clássico). <Code>{build.definition?.name}</Code>
          </div>
        )
      )}
    </Modal>
  )
}
