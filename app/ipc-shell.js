// IPC handler for launching URLs in the user's default browser.
// Narrow channel: only http(s) URLs are accepted.

const { shell } = require('electron');

function register(ipcMain) {
    ipcMain.handle('shell:openExternal', async (_event, url) => {
        if (typeof url !== 'string') {
            return { success: false, error: 'url must be a string' };
        }
        let parsed;
        try {
            parsed = new URL(url);
        } catch (err) {
            return { success: false, error: `invalid URL: ${err.message}` };
        }
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
            return { success: false, error: `disallowed protocol: ${parsed.protocol}` };
        }
        try {
            await shell.openExternal(url);
            return { success: true };
        } catch (err) {
            return { success: false, error: err.message };
        }
    });
}

module.exports = { register };
