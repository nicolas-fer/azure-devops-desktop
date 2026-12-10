// Conectar ao feed: instruções por ferramenta (NuGet, dotnet, npm, Maven, Gradle, pip, twine, Cargo, Universal Packages).
import { AdoIcon } from '@/components/AdoIcon'
import { Button, cx } from '@/components/ui'
import { PROTOCOL_ICON } from './icons'
import { CONNECT_TOOLS, feedBase, feedProject } from './install'
import { ArtifactsFrame, CopyBlock, FeedGate, useArtifactParams, useFeedNav } from './common'
import type { Feed } from './api'

export function ConnectPage() {
  return <FeedGate>{({ org, project, feeds, feed }) => <ConnectBody org={org} project={project} feeds={feeds} feed={feed} />}</FeedGate>
}

function ConnectBody({ org, project, feeds, feed }: { org: string; project: string; feeds: Feed[]; feed: Feed }) {
  const { sp, set } = useArtifactParams()
  const nav = useFeedNav()
  const tool = CONNECT_TOOLS.find((t) => t.key === sp.get('tool')) ?? CONNECT_TOOLS[0]!
  const base = feedBase(org, feedProject(feed), feed.name)
  return (
    <>
      <ArtifactsFrame
        org={org}
        project={project}
        feeds={feeds}
        feed={feed}
        subtitle={'Conectar ao feed · ' + feed.name}
        breadcrumb={
          <Button variant="ghost" size="sm" icon={<AdoIcon name="Back" size={14} />} onClick={() => nav.go('')}>
            Voltar aos pacotes
          </Button>
        }
      />
      <div className="flex min-h-0 flex-1 overflow-hidden">
        <nav aria-label="Ferramentas" className="w-56 shrink-0 overflow-auto border-r border-border py-2">
          {CONNECT_TOOLS.map((t) => {
            const Icon = PROTOCOL_ICON[t.protocol]
            return (
              <button
                key={t.key}
                type="button"
                onClick={() => set({ tool: t.key })}
                className={cx('flex w-full items-center gap-2 border-l-[3px] px-4 py-2 text-left text-sm hover:bg-fill', tool.key === t.key ? 'border-accent bg-row-selected font-semibold' : 'border-transparent')}
              >
                <Icon className="size-3.5 text-muted" />
                {t.label}
              </button>
            )
          })}
        </nav>
        <div className="flex min-w-0 flex-1 flex-col gap-4 overflow-auto p-6">
          <div>
            <h2 className="text-xl font-semibold tracking-[-0.02em]">{tool.label}</h2>
            <p className="text-[12px] text-muted">
              Feed <span className="font-mono">{feed.name}</span> · {base}
            </p>
          </div>
          {tool.steps(org, feed).map((s) => (
            <section key={s.title} className="flex flex-col gap-1">
              <h3 className="text-sm font-semibold">{s.title}</h3>
              {s.text && <p className="text-muted">{s.text}</p>}
              {s.code && <CopyBlock code={s.code} />}
            </section>
          ))}
        </div>
      </div>
    </>
  )
}
