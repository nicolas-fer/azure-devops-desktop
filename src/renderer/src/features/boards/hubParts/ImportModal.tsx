// Importar work items de um CSV: lê o arquivo, mostra a prévia e só grava depois da confirmação.
import { useMemo, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { AdoIcon } from '@/components/AdoIcon'
import { ado, seg } from '@/lib/api'
import { Button, Field, Modal, Select } from '@/components/ui'
import { useWorkItemTypes, wiKey } from '../lib'
import { mapHeader, parseCsv } from './csv'

interface Parsed {
  line: number
  type: string
  fields: Record<string, string>
  problem?: string
}

const PREVIEW_ROWS = 50

export function ImportModal({ org, project, open, onClose, onDone }: { org: string; project: string; open: boolean; onClose: () => void; onDone: (msg: string) => void }) {
  const qc = useQueryClient()
  const types = useWorkItemTypes(org, project)
  const input = useRef<HTMLInputElement>(null)
  const [fileName, setFileName] = useState('')
  const [raw, setRaw] = useState<string[][]>([])
  const [defaultType, setDefaultType] = useState('')
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState(0)
  const [errors, setErrors] = useState<string[]>([])
  const [readError, setReadError] = useState('')

  const typeNames = (types.data ?? []).map((t) => t.name)
  const fallbackType = defaultType || typeNames[0] || ''

  const { rows, mapped, ignored } = useMemo(() => {
    const header = raw[0] ?? []
    const map = header.map((h) => mapHeader(h))
    const ignored = header.filter((_, i) => !map[i] && header[i]?.trim())
    const out: Parsed[] = raw.slice(1).map((cells, i) => {
      const fields: Record<string, string> = {}
      let type = ''
      map.forEach((ref, c) => {
        const v = (cells[c] ?? '').trim()
        if (!ref || !v) return
        if (ref === 'type') type = v
        else fields[ref] = v
      })
      const found = typeNames.find((t) => t.toLowerCase() === (type || fallbackType).toLowerCase())
      let problem: string | undefined
      if (!fields['System.Title']) problem = 'Sem título'
      else if (!found) problem = type ? `Tipo desconhecido: ${type}` : 'Sem tipo'
      return { line: i + 2, type: found ?? type, fields, problem }
    })
    return { rows: out, mapped: map.filter(Boolean) as string[], ignored }
  }, [raw, typeNames.join('|'), fallbackType])

  const valid = rows.filter((r) => !r.problem)

  const reset = () => {
    setFileName('')
    setRaw([])
    setErrors([])
    setReadError('')
    setProgress(0)
  }
  const close = () => {
    if (busy) return
    reset()
    onClose()
  }

  const load = async (file: File | undefined) => {
    reset()
    if (!file) return
    try {
      const parsed = parseCsv(await file.text())
      if (parsed.length < 2) setReadError('O arquivo precisa de uma linha de cabeçalho e ao menos uma linha de dados.')
      else if (!parsed[0]!.some((h) => mapHeader(h) === 'System.Title')) setReadError('Não encontrei a coluna "Título" (ou "Title") no cabeçalho.')
      else {
        setRaw(parsed)
        setFileName(file.name)
      }
    } catch (e) {
      setReadError((e as Error).message)
    }
  }

  const doImport = async () => {
    setBusy(true)
    setErrors([])
    setProgress(0)
    const errs: string[] = []
    let ok = 0
    for (const r of valid) {
      try {
        const ops = Object.entries(r.fields).map(([k, v]) => ({
          op: 'add',
          path: `/fields/${k}`,
          value: k === 'Microsoft.VSTS.Common.Priority' && !Number.isNaN(Number(v)) ? Number(v) : v
        }))
        await ado({ org, path: `${seg(project)}/_apis/wit/workitems/$${seg(r.type)}`, method: 'POST', contentType: 'application/json-patch+json', body: ops })
        ok++
      } catch (e) {
        errs.push(`Linha ${r.line}: ${(e as Error).message}`)
      }
      setProgress((p) => p + 1)
    }
    await qc.invalidateQueries({ queryKey: wiKey(org, project) })
    setBusy(false)
    if (errs.length) setErrors(errs)
    onDone(`${ok} work item(s) importado(s)${errs.length ? `, ${errs.length} com erro` : ''}.`)
    if (!errs.length) {
      reset()
      onClose()
    }
  }

  return (
    <Modal
      open={open}
      onClose={close}
      title="Importar work items"
      width={820}
      footer={
        <>
          <Button onClick={close} disabled={busy}>
            {errors.length ? 'Fechar' : 'Cancelar'}
          </Button>
          <Button variant="primary" loading={busy} disabled={!valid.length || errors.length > 0} onClick={doImport}>
            {busy ? `Importando ${progress}/${valid.length}` : `Importar ${valid.length} item(ns)`}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <p className="text-[12px] text-muted">
          CSV com cabeçalho. Colunas reconhecidas: Título, Tipo, Estado, Atribuído a, Caminho de área, Caminho da iteração, Tags, Descrição e Prioridade (ou o nome do campo, como System.Title). Nada é gravado antes de você confirmar.
        </p>
        <div className="flex items-end gap-3">
          <input ref={input} type="file" accept=".csv,text/csv" className="hidden" onChange={(e) => load(e.target.files?.[0])} />
          <Button icon={<AdoIcon name="Upload" className="size-3.5" />} onClick={() => input.current?.click()} disabled={busy}>
            Escolher arquivo CSV
          </Button>
          {fileName && <span className="pb-1.5 text-sm">{fileName}</span>}
          <span className="flex-1" />
          <Field label="Tipo quando a linha não tiver">
            <Select value={fallbackType} onChange={(e) => setDefaultType(e.target.value)} className="w-44">
              {typeNames.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        {readError && <div className="text-[12px] text-fail-ink">{readError}</div>}
        {rows.length > 0 && (
          <>
            <div className="text-[12px] text-muted">
              {rows.length} linha(s): {valid.length} válida(s), {rows.length - valid.length} com problema (serão ignoradas).
              {ignored.length > 0 && ` Colunas ignoradas: ${ignored.join(', ')}.`}
            </div>
            <div className="max-h-72 overflow-auto rounded-sm border border-border">
              <table className="w-full border-collapse text-sm">
                <thead className="sticky top-0 bg-surface">
                  <tr className="border-b border-border">
                    {['Linha', 'Tipo', 'Título', 'Estado', 'Atribuído a', 'Situação'].map((h) => (
                      <th key={h} className="colhead h-8 px-2 text-left">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.slice(0, PREVIEW_ROWS).map((r) => (
                    <tr key={r.line} className="h-8 border-b border-grid-line">
                      <td className="px-2 text-muted">{r.line}</td>
                      <td className="px-2">{r.type}</td>
                      <td className="max-w-[260px] truncate px-2">{r.fields['System.Title']}</td>
                      <td className="px-2">{r.fields['System.State']}</td>
                      <td className="px-2">{r.fields['System.AssignedTo']}</td>
                      <td className={`px-2 text-[12px] ${r.problem ? 'text-fail-ink' : 'text-done-ink'}`}>{r.problem ?? 'OK'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {rows.length > PREVIEW_ROWS && <div className="px-2 py-1 text-[12px] text-muted">… e mais {rows.length - PREVIEW_ROWS} linha(s) fora da prévia.</div>}
            </div>
            <div className="text-[12px] text-muted">Campos que serão gravados: {mapped.join(', ')}</div>
          </>
        )}
        {errors.length > 0 && (
          <div className="max-h-28 overflow-auto text-[12px] text-fail-ink">
            {errors.map((e) => (
              <div key={e}>{e}</div>
            ))}
          </div>
        )}
      </div>
    </Modal>
  )}