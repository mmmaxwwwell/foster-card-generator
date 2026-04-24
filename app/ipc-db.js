// IPC handlers for database operations. Each exposed db.* function gets its
// own `db:<functionName>` channel so the renderer can call it through the
// narrow contextBridge surface.

const db = require('./db.js');

const METHODS = [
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

function register(ipcMain) {
    for (const method of METHODS) {
        if (typeof db[method] !== 'function') {
            throw new Error(`[ipc-db] db.${method} is not a function`);
        }
        ipcMain.handle(`db:${method}`, async (_event, ...args) => {
            return await db[method](...args);
        });
    }
}

module.exports = { register, METHODS };
