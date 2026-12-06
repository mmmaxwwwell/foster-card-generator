// Calibration must put the page where it belongs on the paper, whichever way
// the printer is off. Cards are printed front, then the sheet is flipped and
// the back printed: any offset left in is doubled on the back.
//
// Run: node --test test/print-calibration.test.js

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const sharp = require('sharp');
const {
    applyCalibrationToPng,
    BORDER_INSET_MM,
    PRINT_DPI,
    PAGE_WIDTH_PX,
    PAGE_HEIGHT_PX
} = require('../app/print-windows.js');

const MM = PRINT_DPI / 25.4;
const TOLERANCE_PX = 2;

// The card sheet's grid: 5 x 2in wide, 2 x 3.5in tall, centred on 11 x 8.5in.
const GRID = {
    left: 0.5 * PRINT_DPI,
    top: 0.75 * PRINT_DPI,
    right: 10.5 * PRINT_DPI,
    bottom: 7.75 * PRINT_DPI
};

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'print-calibration-'));

async function writeSheet(name) {
    const file = path.join(tmp, `${name}.png`);
    const w = GRID.right - GRID.left;
    const h = GRID.bottom - GRID.top;
    await sharp({ create: { width: PAGE_WIDTH_PX, height: PAGE_HEIGHT_PX, channels: 3, background: '#fff' } })
        .composite([{
            input: { create: { width: w, height: h, channels: 3, background: '#000' } },
            left: GRID.left,
            top: GRID.top
        }])
        .withMetadata({ density: PRINT_DPI })
        .png()
        .toFile(file);
    return file;
}

async function inkBounds(file) {
    const { data, info } = await sharp(file).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    let left = Infinity, top = Infinity, right = -1, bottom = -1;
    for (let y = 0; y < info.height; y++) {
        for (let x = 0; x < info.width; x++) {
            if (data[(y * info.width + x) * info.channels] < 128) {
                if (x < left) left = x;
                if (x > right) right = x;
                if (y < top) top = y;
                if (y > bottom) bottom = y;
            }
        }
    }
    return { left, top, right: right + 1, bottom: bottom + 1, width: info.width, height: info.height };
}

// A printer draws file pixel x at paper position scale * x + offset (px),
// measured from the paper's left/top edge.
function printOnPaper(bounds, printer) {
    const sx = printer.scaleX ?? 1;
    const sy = printer.scaleY ?? 1;
    return {
        left: sx * bounds.left + printer.offsetX,
        right: sx * bounds.right + printer.offsetX,
        top: sy * bounds.top + printer.offsetY,
        bottom: sy * bounds.bottom + printer.offsetY
    };
}

// What the person measures on the calibration page: the white space between
// the paper edge and the outer edge of a border drawn BORDER_INSET_MM in.
function measureBorders(printer) {
    const inset = BORDER_INSET_MM * MM;
    const page = printOnPaper(
        { left: inset, top: inset, right: PAGE_WIDTH_PX - inset, bottom: PAGE_HEIGHT_PX - inset },
        printer
    );
    const mm = (px) => Math.round((px / MM) * 10) / 10;
    return {
        left: mm(page.left),
        top: mm(page.top),
        right: mm(PAGE_WIDTH_PX - page.right),
        bottom: mm(PAGE_HEIGHT_PX - page.bottom)
    };
}

// The 100mm dot square, as measured: scale x 100mm.
function measureDots(printer) {
    const h = Math.round((printer.scaleX ?? 1) * 1000) / 10;
    const v = Math.round((printer.scaleY ?? 1) * 1000) / 10;
    return { ab: h, cd: h, bc: v, da: v };
}

async function printCalibrated(name, printer, { borders = true, dots = false } = {}) {
    const src = await writeSheet(name);
    const out = path.join(tmp, `${name}-out.png`);
    await applyCalibrationToPng(src, out, {
        borderCalibration: borders ? measureBorders(printer) : null,
        calibration: dots ? measureDots(printer) : null,
        pageWidthInches: 11,
        pageHeightInches: 8.5
    });
    const bounds = await inkBounds(out);
    const meta = await sharp(out).metadata();
    return { paper: printOnPaper(bounds, printer), bounds, meta };
}

function assertNear(actual, expected, label) {
    for (const side of ['left', 'top', 'right', 'bottom']) {
        assert.ok(
            Math.abs(actual[side] - expected[side]) <= TOLERANCE_PX,
            `${label}: ${side} at ${actual[side].toFixed(1)}px, expected ${expected[side]}px`
        );
    }
}

// Flipping the sheet left-to-right for the back: paper x becomes W - x.
function flipX(r) {
    return { left: PAGE_WIDTH_PX - r.right, right: PAGE_WIDTH_PX - r.left, top: r.top, bottom: r.bottom };
}

const OFFSETS = {
    'right and down': { offsetX: 2 * MM, offsetY: 1.5 * MM },
    'left and up': { offsetX: -2 * MM, offsetY: -1.5 * MM },
    'right and up': { offsetX: 3 * MM, offsetY: -1 * MM }
};

test('without calibration the sheet is passed through at page size and 360 DPI', async () => {
    const src = await writeSheet('plain');
    const out = path.join(tmp, 'plain-out.png');
    await applyCalibrationToPng(src, out, { pageWidthInches: 11, pageHeightInches: 8.5 });
    const bounds = await inkBounds(out);
    assert.equal(bounds.width, PAGE_WIDTH_PX);
    assert.equal(bounds.height, PAGE_HEIGHT_PX);
    assertNear(bounds, GRID, 'grid');
    assert.equal(Math.round((await sharp(out).metadata()).density), PRINT_DPI);
});

test('a border calibration of exactly 5mm everywhere changes nothing', async () => {
    const { paper, bounds } = await printCalibrated('true', { offsetX: 0, offsetY: 0 });
    assert.equal(bounds.width, PAGE_WIDTH_PX);
    assert.equal(bounds.height, PAGE_HEIGHT_PX);
    assertNear(paper, GRID, 'grid');
});

for (const [name, printer] of Object.entries(OFFSETS)) {
    test(`a printer that shifts the page ${name} prints the grid in place`, async () => {
        const { paper, bounds, meta } = await printCalibrated(`shift-${name}`, printer);
        assert.equal(bounds.width, PAGE_WIDTH_PX, 'processed image stays page sized');
        assert.equal(bounds.height, PAGE_HEIGHT_PX, 'processed image stays page sized');
        assert.equal(Math.round(meta.density), PRINT_DPI);
        assertNear(paper, GRID, 'grid on paper');
    });

    test(`front and flipped back line up on a printer that shifts ${name}`, async () => {
        const front = (await printCalibrated(`front-${name}`, printer)).paper;
        const back = (await printCalibrated(`back-${name}`, printer)).paper;
        assertNear(flipX(back), front, 'back under front');
    });
}

test('scale and offset calibration together print the grid in place', async () => {
    const printer = { scaleX: 0.98, scaleY: 0.985, offsetX: -1.5 * MM, offsetY: 2 * MM };
    const { paper, bounds } = await printCalibrated('scaled', printer, { dots: true });
    assert.equal(bounds.width, PAGE_WIDTH_PX);
    assert.equal(bounds.height, PAGE_HEIGHT_PX);
    assertNear(paper, GRID, 'grid on paper');
});

test('a side left unmeasured falls back to the opposite side', async () => {
    const printer = { offsetX: 2 * MM, offsetY: -1 * MM };
    const borders = measureBorders(printer);
    const src = await writeSheet('partial');
    const out = path.join(tmp, 'partial-out.png');
    await applyCalibrationToPng(src, out, {
        borderCalibration: { left: borders.left, top: null, right: null, bottom: borders.bottom },
        pageWidthInches: 11,
        pageHeightInches: 8.5
    });
    assertNear(printOnPaper(await inkBounds(out), printer), GRID, 'grid on paper');
});
