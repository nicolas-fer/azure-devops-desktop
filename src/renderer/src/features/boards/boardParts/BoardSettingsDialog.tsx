// Diálogo de configurações do quadro (engrenagem): Cartões, Quadro e Geral, como no portal.
import { useState } from 'react'
import { Button, Modal } from '@/components/ui'
import { CardFieldsSection, CardRulesSection } from './SettingsCards'
import { BoardStructureSection, ReorderSection } from './SettingsBoard'
import { GeneralSection } from './SettingsGeneral'
import type { SettingsCtx } from './SettingsShared'

type SectionKey = 'fields' | 'styles' | 'tags' | 'columns' | 'rows' | 'reorder' | 'backlogs' | 'days' | 'bugs'
const GROUPS: { title: string; items: [SectionKey, string][] }[] = [
  {
    title: 'Cartões',
    items: [
      ['fields', 'Campos'],
      ['styles', 'Estilos'],
      ['tags', 'Cores de tag']
    ]
  },
  {
    title: 'Quadro',
    items: [
      ['columns', 'Colunas'],
      ['rows', 'Raias'],
      ['reorder', 'Reordenação de cartões']
    ]
  },
  {
    title: 'Geral',
    items: [
      ['backlogs', 'Backlogs'],
      ['days', 'Dias úteis'],
      ['bugs', 'Trabalho com bugs']
    ]
  }
]

export function BoardSettingsDialog({ open, onClose, ctx, reorder, onReorderChange }: { open: boolean; onClose: () => void; ctx: SettingsCtx; reorder: boolean; onReorderChange: (v: boolean) => void }) {
  const [section, setSection] = useState<SectionKey>('fields')
  return (
    <Modal open={open} onClose={onClose} title="Configurações do quadro" width={980} footer={<Button onClick={onClose}>Fechar</Button>}>
      <div className="flex min-h-[420px] gap-5">
        <nav className="flex w-48 shrink-0 flex-col gap-3 border-r border-border pr-3" aria-label="Seções">
          {GROUPS.map((g) => (
            <div key={g.title}>
              <div className="text-base font-semibold mb-1">{g.title}</div>
              {g.items.map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  aria-current={section === k}
                  onClick={() => setSection(k)}
                  className={`flex h-7 w-full items-center rounded-sm px-2 text-left text-sm hover:bg-row-hover ${section === k ? 'bg-row-selected font-semibold' : ''}`}
                >
                  {label}
                </button>
              ))}
            </div>
          ))}
        </nav>
        <div className="min-w-0 flex-1">
          {section === 'fields' && <CardFieldsSection key={ctx.board.id} ctx={ctx} />}
          {section === 'styles' && <CardRulesSection key={ctx.board.id} ctx={ctx} kind="styles" />}
          {section === 'tags' && <CardRulesSection key={ctx.board.id} ctx={ctx} kind="tags" />}
          {section === 'columns' && <BoardStructureSection key={ctx.board.id} ctx={ctx} kind="columns" />}
          {section === 'rows' && <BoardStructureSection key={ctx.board.id} ctx={ctx} kind="rows" />}
          {section === 'reorder' && <ReorderSection ctx={ctx} reorder={reorder} onChange={onReorderChange} />}
          {section === 'backlogs' && <GeneralSection ctx={ctx} kind="backlogs" />}
          {section === 'days' && <GeneralSection ctx={ctx} kind="days" />}
          {section === 'bugs' && <GeneralSection ctx={ctx} kind="bugs" />}
        </div>
      </div>
    </Modal>
  )
}
