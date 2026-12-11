import { app, BrowserWindow, ipcMain, Menu, nativeTheme, shell } from 'electron'
import { join } from 'node:path'
import { adoRequest, type AdoRequest } from './ado'
import { killAllSessions, killSession, resizeSession, spawnSession, writeSession, type SpawnOptions } from './pty'
import { commandExists, pickFolder } from './clone'

// Menu sem "Fechar janela" (Ctrl+W) e sem "Recarregar" em Ctrl+R/F5: esses atalhos são do renderer
// (fechar aba e recarregar os dados sem perder abas). Recarregar a janela inteira fica em Ctrl+Shift+R.
Menu.setApplicationMenu(
  Menu.buildFromTemplate([
    { role: 'editMenu' },
    {
      label: 'Exibir',
      submenu: [
        { role: 'forceReload', label: 'Recarregar janela', accelerator: 'CmdOrCtrl+Shift+R' },
        { role: 'toggleDevTools', label: 'Ferramentas de desenvolvedor' },
        { type: 'separator' },
        { role: 'resetZoom', label: 'Zoom padrão' },
        { role: 'zoomIn', label: 'Aumentar zoom' },
        { role: 'zoomOut', label: 'Diminuir zoom' },
        { type: 'separator' },
        { role: 'togglefullscreen', label: 'Tela cheia' }
      ]
    }
  ])
)

const TITLE_BAR_HEIGHT = 36

function createWindow(): void {
  // Cores da abertura, pelo tema do sistema; o renderer manda as do tema do app assim que carrega (window:titleBar).
  const dark = nativeTheme.shouldUseDarkColors
  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1000,
    minHeight: 640,
    title: 'DevOps Desktop',
    // Abas na barra de título: o Windows desenha minimizar/maximizar/fechar sobre a faixa de 36px.
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: dark ? '#11100f' : '#dadada', symbolColor: dark ? '#ffffff' : '#000000', height: TITLE_BAR_HEIGHT },
    // Em dev o ícone vem do build/icon.ico; no app empacotado o electron-builder
    // grava o mesmo ícone no .exe e a janela herda dele.
    icon: app.isPackaged ? undefined : join(app.getAppPath(), 'build/icon.ico'),
    backgroundColor: dark ? '#252423' : '#f8f8f8',
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false,
      contextIsolation: true
    }
  })

  // Links externos abrem no navegador padrão
  win.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url)
    return { action: 'deny' }
  })

  // Fechar a janela encerra os terminais da Revisão IA
  win.on('closed', killAllSessions)

  if (process.env.ELECTRON_RENDERER_URL) win.loadURL(process.env.ELECTRON_RENDERER_URL)
  else win.loadFile(join(__dirname, '../renderer/index.html'))
}

ipcMain.handle('ado:request', (_e, req: AdoRequest) => adoRequest(req))
ipcMain.handle('ado:hasPat', () => Boolean(process.env.AZURE_DEVOPS_EXT_PAT))
ipcMain.handle('ado:defaultOrg', () => process.env.AZURE_DEVOPS_ORG ?? null)
ipcMain.handle('shell:openExternal', (_e, url: string) => shell.openExternal(url))
// Botões da janela na cor da faixa de abas. O macOS não tem essa faixa desenhada pelo sistema.
ipcMain.handle('window:titleBar', (e, colors: { color: string; symbolColor: string }) => {
  if (process.platform === 'darwin') return
  BrowserWindow.fromWebContents(e.sender)?.setTitleBarOverlay({ color: colors.color, symbolColor: colors.symbolColor, height: TITLE_BAR_HEIGHT })
})

// Terminal da Revisão IA (PTY) e escolha da pasta do clone
ipcMain.handle('pty:spawn', (e, opts: SpawnOptions) => spawnSession(e.sender, opts))
ipcMain.handle('pty:write', (_e, id: number, data: string) => writeSession(id, data))
ipcMain.handle('pty:resize', (_e, id: number, cols: number, rows: number) => resizeSession(id, cols, rows))
ipcMain.handle('pty:kill', (_e, id: number) => killSession(id))
ipcMain.handle('clone:pickFolder', (e) => pickFolder(BrowserWindow.fromWebContents(e.sender)))
ipcMain.handle('cli:exists', (_e, name: string) => commandExists(name))

app.whenReady().then(() => {
  createWindow()
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

app.on('before-quit', killAllSessions)
