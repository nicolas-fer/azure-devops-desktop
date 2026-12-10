// Modelo e helpers do editor YAML: tipos das tasks, trecho para inserir no cursor e download do arquivo.
import type * as Monaco from 'monaco-editor'

export interface TaskInput {
  name: string
  label?: string
  type?: string
  required?: boolean
  defaultValue?: string
  helpMarkDown?: string
  options?: Record<string, string>
}

export interface TaskDefinition {
  id: string
  name: string
  friendlyName?: string
  description?: string
  category?: string
  version?: { Major: number; Minor: number; Patch: number }
  deprecated?: boolean
  preview?: boolean
  inputs?: TaskInput[]
}

export interface YamlEditorRef {
  editor: Monaco.editor.IStandaloneCodeEditor
  monaco: typeof Monaco
}

const PLAIN = /^[\w$@./\\()][\w $@./\\()\[\]:,=+*~-]*$/
const RESERVED = /^(true|false|yes|no|on|off|null|~)$/i
const NUMBER = /^[-+]?(\d+(\.\d+)?|\.\d+)$/

/** Valor padrão de uma input (boolean sem default é false). */
export function defaultOf(input: TaskInput): string {
  if (input.type === 'boolean') return input.defaultValue === 'true' ? 'true' : 'false'
  return input.defaultValue ?? ''
}

/** Escreve um escalar YAML: plano quando seguro, entre aspas caso contrário. */
export function yamlScalar(value: string): string {
  const plain = PLAIN.test(value) && !/: |\s#|:$|\s$/.test(value) && !RESERVED.test(value) && !NUMBER.test(value)
  if (plain) return value
  return `"${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`
}

function inputLines(input: TaskInput, value: string): string[] {
  if (input.type === 'boolean') return [`    ${input.name}: ${value === 'true' ? 'true' : 'false'}`]
  if (value.includes('\n')) return [`    ${input.name}: |`, ...value.split('\n').map((l) => `      ${l}`)]
  return [`    ${input.name}: ${yamlScalar(value)}`]
}

/** Trecho YAML da task no formato do portal. Entram os obrigatórios e os inputs diferentes do default. */
export function buildTaskSnippet(task: TaskDefinition, values: Record<string, string>): string {
  const major = task.version?.Major ?? 1
  const lines = [`- task: ${task.name}@${major}`]
  const entries = (task.inputs ?? []).flatMap((input) => {
    const value = values[input.name] ?? defaultOf(input)
    if (!input.required && value === defaultOf(input)) return []
    return inputLines(input, value)
  })
  if (entries.length) lines.push('  inputs:', ...entries)
  return lines.join('\n')
}

/** Insere o trecho logo abaixo da linha do cursor, na indentação dela. */
export function insertSnippet({ editor, monaco }: YamlEditorRef, snippet: string) {
  const model = editor.getModel()
  if (!model) return
  const line = editor.getPosition()?.lineNumber ?? model.getLineCount()
  const indent = model.getLineContent(line).match(/^\s*/)?.[0] ?? ''
  const body = snippet
    .split('\n')
    .map((l) => indent + l)
    .join('\n')
  const end = model.getLineMaxColumn(line)
  editor.executeEdits('assistente-tasks', [{ range: new monaco.Range(line, end, line, end), text: '\n' + body, forceMoveMarkers: true }])
  editor.focus()
}

/** Baixa um texto como arquivo pelo navegador. */
export function downloadText(content: string, filename: string) {
  const url = URL.createObjectURL(new Blob([content], { type: 'text/yaml;charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
