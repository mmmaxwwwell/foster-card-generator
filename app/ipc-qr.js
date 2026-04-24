// IPC handler for generating QR code data URLs. Called by the renderer
// during template preview. We forward to the `qrcode` npm package which
// only ships a CommonJS build, so it has to live in the main process.

const QRCode = require('qrcode');

function register(ipcMain) {
    ipcMain.handle('qr:toDataURL', async (_event, text, opts) => {
        try {
            const dataUrl = await QRCode.toDataURL(String(text || ''), opts || {});
            return { success: true, dataUrl };
        } catch (err) {
            return { success: false, error: err.message };
        }
    });
}

module.exports = { register };
