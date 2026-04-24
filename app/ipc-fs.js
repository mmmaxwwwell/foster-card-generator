// IPC handlers for the narrow set of filesystem operations the renderer
// needs. No generic "read any path" channel — every handler only touches
// app-owned directories (log file, scraper temp dir).

const fs = require('fs');
const path = require('path');
const db = require('./db.js');
const { getTmpDir } = require('./paths.js');

function getLogFile() {
    return path.join(db.getDbDir(), 'app.log');
}

function resolveScraperImagePath(imagePath) {
    if (!imagePath || typeof imagePath !== 'string') {
        throw new Error('imagePath required');
    }
    // Only accept paths inside the app's tmp dir. This is the only place
    // scrapers write temp images. Reject any path outside that tree.
    const tmpDir = path.resolve(getTmpDir());
    const resolved = path.isAbsolute(imagePath) ? path.resolve(imagePath) : path.resolve(tmpDir, imagePath);
    if (!resolved.startsWith(tmpDir + path.sep) && resolved !== tmpDir) {
        throw new Error(`fs:scraperTempImage: path outside tmp dir: ${resolved}`);
    }
    return resolved;
}

function register(ipcMain) {
    ipcMain.handle('fs:appendLog', async (_event, line) => {
        try {
            const logFile = getLogFile();
            fs.appendFileSync(logFile, String(line));
            return { success: true };
        } catch (err) {
            return { success: false, error: err.message };
        }
    });

    // Read a scraper-written temp image, return as { hex, mime, dataUrl, basename }.
    ipcMain.handle('fs:readScraperTempImage', async (_event, imagePath) => {
        const resolved = resolveScraperImagePath(imagePath);
        const buffer = fs.readFileSync(resolved);
        const ext = path.extname(resolved).slice(1).toLowerCase();
        const mimeTypes = {
            jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png',
            gif: 'image/gif', webp: 'image/webp',
        };
        const mime = mimeTypes[ext] || 'image/jpeg';
        let hex = '';
        for (let i = 0; i < buffer.length; i++) {
            hex += buffer[i].toString(16).padStart(2, '0');
        }
        const base64 = buffer.toString('base64');
        return {
            hex,
            mime,
            basename: path.basename(resolved),
            dataUrl: `data:${mime};base64,${base64}`,
        };
    });

    ipcMain.handle('fs:unlinkScraperTempImage', async (_event, imagePath) => {
        const resolved = resolveScraperImagePath(imagePath);
        try {
            fs.unlinkSync(resolved);
            return { success: true };
        } catch (err) {
            return { success: false, error: err.message };
        }
    });
}

module.exports = { register };
