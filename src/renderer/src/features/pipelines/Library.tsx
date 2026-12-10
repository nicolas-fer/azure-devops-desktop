// Library: grupos de variáveis e secure files, no formato do portal (lista + página do item). Estado na query string (?tab=&group=&file=).
import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Button, PageHeader, Tabs, Toolbar, ToolbarSearch } from '@/components/ui'
import { useScope } from '@/lib/context'
import { useSecureFiles, useVariableGroups } from './queries'
import { GroupsList } from './libraryParts/GroupsList'
import { GroupPage, cloneDraft, type GroupDraft } from './libraryParts/GroupPage'
import { SecureFilePage, SecureFilesList, UploadSecureFileModal } from './libraryParts/SecureFiles'
import { AdoIcon } from '@/components/AdoIcon'

type LibTab = 'groups' | 'securefiles'

/** Faixa de filtro da lista: só aparece quando a lista tem itens (lista vazia mostra apenas o estado vazio). */
function LibrarySearch({ placeholder, value, onChange }: { placeholder: string; value: string; onChange: (v: string) => void }) {
  return (
    <Toolbar>
      <ToolbarSearch placeholder={placeholder} aria-label="Buscar" value={value} onChange={(e) => onChange(e.target.value)} />
    </Toolbar>
  )
}

function GroupsTab({ org, project, search, onSearch, onOpen }: { org: string; project: string; search: string; onSearch: (v: string) => void; onOpen: (id: number) => void }) {
  const groups = useVariableGroups(org, project)
  return (
    <>
      {(groups.data?.length ?? 0) > 0 && <LibrarySearch placeholder="Buscar grupos de variáveis" value={search} onChange={onSearch} />}
      <GroupsList org={org} project={project} search={search} onOpen={onOpen} />
    </>
  )
}

function SecureFilesTab({ org, project, search, onSearch, onOpen }: { org: string; project: string; search: string; onSearch: (v: string) => void; onOpen: (id: string) => void }) {
  const files = useSecureFiles(org, project)
  return (
    <>
      {(files.data?.length ?? 0) > 0 && <LibrarySearch placeholder="Buscar secure files" value={search} onChange={onSearch} />}
      <SecureFilesList org={org} project={project} search={search} onOpen={onOpen} />
    </>
  )
}

export function Library() {
  const { org, project } = useScope()
  const [params, setParams] = useSearchParams()
  const tab: LibTab = params.get('tab') === 'securefiles' ? 'securefiles' : 'groups'
  const groupParam = params.get('group')
  const fileParam = params.get('file')
  const [search, setSearch] = useState('')
  const [upload, setUpload] = useState(false)
  const [template, setTemplate] = useState<GroupDraft | null>(null)

  const go = (next: Record<string, string>) => setParams(next, { replace: false })
  const toList = (t: LibTab) => go(t === 'groups' ? {} : { tab: t })

  if (tab === 'groups' && groupParam) {
    const id = groupParam === 'new' ? null : Number(groupParam)
    return (
      <GroupPage
        key={groupParam}
        org={org}
        project={project}
        groupId={id}
        template={id === null ? template : null}
        onBack={() => {
          setTemplate(null)
          toList('groups')
        }}
        onOpen={(gid) => {
          setTemplate(null)
          go({ group: String(gid) })
        }}
        onClone={(g) => {
          setTemplate(cloneDraft(g))
          go({ group: 'new' })
        }}
      />
    )
  }
  if (tab === 'securefiles' && fileParam) {
    return <SecureFilePage key={fileParam} org={org} project={project} fileId={fileParam} onBack={() => toList('securefiles')} />
  }

  return (
    <>
      <PageHeader
        title="Library"
        actions={
          tab === 'groups' ? (
            <Button variant="primary" icon={<AdoIcon name="CalculatorAddition" size={14} />} onClick={() => { setTemplate(null); go({ group: 'new' }) }}>
              Grupo de variáveis
            </Button>
          ) : (
            <Button variant="primary" icon={<AdoIcon name="CalculatorAddition" size={14} />} onClick={() => setUpload(true)}>
              Secure file
            </Button>
          )
        }
      >
        <Tabs<LibTab>
          value={tab}
          onChange={(t) => {
            setSearch('')
            toList(t)
          }}
          tabs={[
            { key: 'groups', label: 'Grupos de variáveis' },
            { key: 'securefiles', label: 'Secure files' }
          ]}
        />
      </PageHeader>
      {tab === 'groups' ? (
        <GroupsTab org={org} project={project} search={search} onSearch={setSearch} onOpen={(id) => go({ group: String(id) })} />
      ) : (
        <SecureFilesTab org={org} project={project} search={search} onSearch={setSearch} onOpen={(id) => go({ tab: 'securefiles', file: id })} />
      )}
      {upload && (
        <UploadSecureFileModal
          org={org}
          project={project}
          onClose={() => setUpload(false)}
          onDone={(f) => {
            setUpload(false)
            go({ tab: 'securefiles', file: f.id })
          }}
        />
      )}
    </>
  )
}
