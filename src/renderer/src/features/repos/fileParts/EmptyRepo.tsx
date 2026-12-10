import { Check } from 'lucide-react'
import { AdoIcon } from '@/components/AdoIcon'
// Repositório vazio: tela do portal com instruções de clone, push de repositório existente, importar e inicializar.
import { useState } from 'react'
import { Button, Select } from '@/components/ui'
import { useRepoMutation, type GitRepo } from '../repoApi'
import { GITIGNORES, initializeRepo } from './gitApi'
import { errMsg } from './util'

function CopyBlock({ text }: { text: string }) {
  const [ok, setOk] = useState(false)
  return (
    <div className="flex items-start gap-2 rounded-sm border border-border bg-surface-2 p-2">
      <pre className="min-w-0 flex-1 overflow-auto whitespace-pre font-mono text-[12.5px] leading-5">{text}</pre>
      <Button
        size="sm"
        icon={ok ? <Check className="size-3.5" /> : <AdoIcon name="Copy" className="size-3.5" />}
        onClick={async () => {
          await navigator.clipboard.writeText(text).catch(() => undefined)
          setOk(true)
          setTimeout(() => setOk(false), 1500)
        }}
      >
        {ok ? 'Copiado' : 'Copiar'}
      </Button>
    </div>
  )
}

export function EmptyRepo({ org, project, repo, onImport, onClone, onInitialized }: { org: string; project: string; repo: GitRepo; onImport: () => void; onClone: () => void; onInitialized: () => void }) {
  const [readme, setReadme] = useState(true)
  const [ignore, setIgnore] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const init = useRepoMutation(org, project, () => initializeRepo(org, project, repo.name, 'main', readme, ignore))
  return (
    <div className="scroll flex min-h-0 flex-1 flex-col gap-6 overflow-auto p-6">
      <div>
        <h2 className="text-[16px] font-semibold">{repo.name} está vazio. Adicione código!</h2>
        <p className="text-sm text-muted">Clone o repositório, envie um repositório existente ou importe outro.</p>
      </div>
      <section className="flex flex-col gap-2">
        <div className="text-base font-semibold">Clonar para o computador</div>
        <div className="flex items-center gap-2">
          <Button size="sm" onClick={onClone}>Clonar (HTTPS e SSH)</Button>
        </div>
        <CopyBlock text={repo.remoteUrl} />
        <CopyBlock text={repo.sshUrl} />
      </section>
      <section className="flex flex-col gap-2">
        <div className="text-base font-semibold">Ou enviar um repositório existente pela linha de comando</div>
        <CopyBlock text={'git remote add origin ' + repo.remoteUrl + '\ngit push -u origin --all'} />
        <p className="text-[12px] text-muted">Use o PAT como senha ao enviar por HTTPS.</p>
      </section>
      <section className="flex flex-col gap-2">
        <div className="text-base font-semibold">Ou importar de outro repositório</div>
        <div>
          <Button size="sm" onClick={onImport}>Importar</Button>
        </div>
      </section>
      <section className="flex flex-col gap-2">
        <div className="text-base font-semibold">Ou inicializar com um README ou .gitignore</div>
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={readme} onChange={(e) => setReadme(e.target.checked)} />
            Adicionar um README
          </label>
          <Select className="w-48" value={ignore} onChange={(e) => setIgnore(e.target.value)} aria-label=".gitignore">
            <option value="">Sem .gitignore</option>
            {Object.keys(GITIGNORES).map((k) => (
              <option key={k} value={k}>{k}</option>
            ))}
          </Select>
          <Button
            variant="primary"
            size="sm"
            loading={init.isPending}
            disabled={!readme && !ignore}
            onClick={() => {
              setErr(null)
              init.mutate(undefined, { onSuccess: () => onInitialized(), onError: (e) => setErr(errMsg(e)) })
            }}
          >
            Inicializar
          </Button>
        </div>
        {err && <div className="text-[12px] text-fail-ink">{err}</div>}
      </section>
    </div>
  )
}
