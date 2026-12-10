// Editor YAML (Monaco) que expõe a instância para inserir trechos no cursor.
import { useEffect, type MutableRefObject } from 'react'
import Editor, { type OnMount } from '@monaco-editor/react'
import type { YamlEditorRef } from './model'

const theme = () => (window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'vs-dark')

export function YamlEditor({
  value,
  onChange,
  editorRef
}: {
  value: string
  onChange: (v: string) => void
  editorRef: MutableRefObject<YamlEditorRef | null>
}) {
  useEffect(() => () => {
    editorRef.current = null
  }, [editorRef])

  const onMount: OnMount = (editor, monaco) => {
    editorRef.current = { editor, monaco }
  }

  return (
    <Editor
      height="100%"
      value={value}
      language="yaml"
      theme={theme()}
      onChange={(v) => onChange(v ?? '')}
      onMount={onMount}
      options={{ minimap: { enabled: false }, fontSize: 13, scrollBeyondLastLine: false, automaticLayout: true }}
    />
  )
}
