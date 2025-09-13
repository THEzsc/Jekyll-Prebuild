const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  openFileDialog: () => ipcRenderer.invoke('dialog:openFile'),
  processMarkdownFiles: (files, userInput = null) => ipcRenderer.invoke('process:markdownFiles', files, userInput),
  showInputForm: (data) => ipcRenderer.invoke('form:show', data),
  scrapeWebsiteData: () => ipcRenderer.invoke('scrape:websiteData'),
  onProcessingUpdate: (callback) => ipcRenderer.on('processing:update', callback),
  removeAllListeners: (channel) => ipcRenderer.removeAllListeners(channel)
});