// Preload script for the main BrowserWindow. Runs with sandbox=true, so no
// require() besides electron's contextBridge/ipcRenderer is allowed. The
// renderer only sees what we expose here — no generic ipcRenderer passthrough,
// every capability is a named function.

const { contextBridge, ipcRenderer } = require('electron');

const dbMethods = [
    'initializeAsync',
    'getDbDir',
    'getDbPath',

    'getAllAnimals',
    'getAnimalById',
    'getImageAsDataUrl',
    'createAnimal',
    'updateAnimal',
    'deleteAnimal',
    'deleteAnimals',
    'getAnimalAttributes',
    'updateAnimalAttributes',
    'getAnimalPhotoUrls',
    'updateAnimalPhotoUrls',

    'getAllRescues',
    'getRescueById',
    'getRescueByScraperType',
    'getRescueLogoAsDataUrl',
    'createRescue',
    'updateRescue',
    'deleteRescue',

    'getAllPrintProfiles',
    'getPrintProfilesByPrinter',
    'getPrintProfileById',
    'getDefaultPrintProfileForPrinter',
    'createPrintProfile',
    'updatePrintProfile',
    'deletePrintProfile',
    'setDefaultPrintProfile',

    'getAllTemplates',
    'getTemplateById',
    'getTemplateByName',
    'createTemplate',
    'updateTemplate',
    'deleteTemplate',

    'getSetting',
    'getAllSettings',
    'setSetting',
    'deleteSetting',
];

const db = {};
for (const m of dbMethods) {
    db[m] = (...args) => ipcRenderer.invoke(`db:${m}`, ...args);
}

contextBridge.exposeInMainWorld('electronAPI', {
    platform: process.platform,

    db,

    card: {
        generate: (opts) => ipcRenderer.invoke('card:generate', opts),
    },

    fs: {
        appendLog: (line) => ipcRenderer.invoke('fs:appendLog', line),
        readScraperTempImage: (imagePath) => ipcRenderer.invoke('fs:readScraperTempImage', imagePath),
        unlinkScraperTempImage: (imagePath) => ipcRenderer.invoke('fs:unlinkScraperTempImage', imagePath),
    },

    shell: {
        openExternal: (url) => ipcRenderer.invoke('shell:openExternal', url),
    },

    qr: {
        toDataURL: (text, opts) => ipcRenderer.invoke('qr:toDataURL', text, opts),
    },

    scrape: {
        animalPageWagtopia: (url) => ipcRenderer.invoke('scrape-animal-page-wagtopia', url),
        animalPageAdoptapet: (url) => ipcRenderer.invoke('scrape-animal-page-adoptapet', url),
        animalListWagtopia: (orgId) => ipcRenderer.invoke('scrape-animal-list-wagtopia', orgId),
        animalListAdoptapet: (shelterId) => ipcRenderer.invoke('scrape-animal-list-adoptapet', shelterId),
    },

    printing: {
        getPrinters: () => ipcRenderer.invoke('get-printers'),
        printImage: (filePath, options) => ipcRenderer.invoke('print-image', filePath, options),
        getPrintProfiles: (printerName) => ipcRenderer.invoke('get-print-profiles', printerName),
        getPrintProfile: (id) => ipcRenderer.invoke('get-print-profile', id),
        getDefaultPrintProfile: (printerName) => ipcRenderer.invoke('get-default-print-profile', printerName),
        savePrintProfile: (profile) => ipcRenderer.invoke('save-print-profile', profile),
        deletePrintProfile: (id) => ipcRenderer.invoke('delete-print-profile', id),
        setDefaultPrintProfile: (id) => ipcRenderer.invoke('set-default-print-profile', id),
        generateCalibrationPage: (outputDir) => ipcRenderer.invoke('generate-calibration-page', outputDir),
        printCalibrationPage: (options) => ipcRenderer.invoke('print-calibration-page', options),
        getCalibrationInfo: () => ipcRenderer.invoke('get-calibration-info'),
    },

    app: {
        openInGimp: (filePath) => ipcRenderer.invoke('open-in-gimp', filePath),
        openMultipleInGimp: (filePaths) => ipcRenderer.invoke('open-multiple-in-gimp', filePaths),
        deleteDatabaseAndReload: () => ipcRenderer.invoke('delete-database-and-reload'),
    },
});
