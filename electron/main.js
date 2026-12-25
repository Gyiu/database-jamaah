const path = require('path');
const { app, BrowserWindow, dialog } = require('electron');
const { startServer } = require('../server/index');

let mainWindow = null;
let serverHandle = null;

async function createWindow() {
  const isDev = !app.isPackaged && process.env.ELECTRON_DEV === '1';

  const sqlitePath = app.isPackaged
    ? path.join(app.getPath('userData'), 'bangsal-timur.db')
    : path.join(process.cwd(), 'data', 'bangsal-timur.db');

  const appRoot = app.getAppPath();

  serverHandle = await startServer({
    host: '127.0.0.1',
    port: isDev ? 3001 : 0,
    distDir: path.join(appRoot, 'dist'),
    dbOptions: {
      dbType: process.env.DB_TYPE || 'sqlite',
      sqlitePath,
    },
  });

  mainWindow = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 960,
    minHeight: 640,
    title: 'Database Bangsal Timur',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(appRoot, 'electron', 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  if (isDev) {
    await mainWindow.loadURL('http://localhost:5173');
  } else {
    await mainWindow.loadURL(`http://127.0.0.1:${serverHandle.port}`);
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

app.whenReady().then(async () => {
  try {
    await createWindow();
  } catch (err) {
    dialog.showErrorBox(
      'Gagal Menjalankan Aplikasi',
      `Terjadi kesalahan saat memulai Database Bangsal Timur:\n${err.message}`
    );
    app.quit();
  }
});

app.on('window-all-closed', async () => {
  if (serverHandle) {
    try {
      await serverHandle.close();
    } catch {
      // ignore close errors during shutdown
    }
    serverHandle = null;
  }
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('activate', async () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    await createWindow();
  }
});
