export function downloadText(filename: string, text: string, mime: string) {
  const url = URL.createObjectURL(new Blob([text], { type: mime }))
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

const csvCell = (value: string) => `"${value.replace(/"/g, '""')}"`

export function toCsv(rows: string[][]) {
  return rows.map((row) => row.map((cell) => csvCell(cell ?? '')).join(',')).join('\r\n')
}
