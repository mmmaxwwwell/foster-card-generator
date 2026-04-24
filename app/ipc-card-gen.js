// IPC handler for card/flyer generation. The renderer passes IDs and a
// template selector; the handler reads the animal + rescue from the DB,
// assembles the Handlebars params (including image data URLs), and
// dispatches to the appropriate generator.

const db = require('./db.js');

// Lazy-load to defer requiring `sharp` / `puppeteer` until the first
// card-generation call. The packaged app's asar-unpacked bundle doesn't
// include libvips eagerly, and we don't want startup to crash when those
// native deps aren't exercised (e.g. on the main screen).
let cardGen = null;
function getCardGen() {
    if (!cardGen) cardGen = require('./generate-card-cli.js');
    return cardGen;
}

function buildTraits(animal, storedTraits) {
    if (Array.isArray(storedTraits) && storedTraits.length > 0) return storedTraits;

    const traits = [];
    if (animal.breed) traits.push(animal.breed);
    if (animal.age_long) traits.push(animal.age_long);
    if (animal.size) traits.push(animal.size);
    if (animal.gender) traits.push(animal.gender);
    if (animal.shots) traits.push('Up to date on shots');
    if (animal.housetrained) traits.push('Housetrained');
    if (animal.kids === 1 || animal.kids === true) traits.push('Good with kids');
    if (animal.dogs === 1 || animal.dogs === true) traits.push('Good with dogs');
    if (animal.cats === 1 || animal.cats === true) traits.push('Good with cats');
    return traits;
}

function buildParams(animal, rescue, traits) {
    const portraitDataUrl = db.getImageAsDataUrl(animal.id) || '';
    const logoDataUrl = rescue ? (db.getRescueLogoAsDataUrl(rescue.id) || '') : '';

    const params = {
        name: animal.name,
        breed: animal.breed,
        ageShort: animal.age_short,
        ageLong: animal.age_long,
        size: animal.size,
        gender: animal.gender,
        shots: animal.shots,
        housetrained: animal.housetrained,
        kids: animal.kids,
        dogs: animal.dogs,
        cats: animal.cats,
        slug: animal.slug,
        bio: animal.bio || '',
        portrait: portraitDataUrl,
        rescueName: rescue?.name || 'Paws Rescue League',
        rescueWebsite: rescue?.website || 'pawsrescueleague.org',
        logo: logoDataUrl
    };

    for (let i = 0; i < 16; i++) {
        params[`trait${i + 1}`] = traits[i] || '';
    }

    return params;
}

function register(ipcMain) {
    // opts: { animalId, rescueId?, templateName?, templateId?, side? }
    // Exactly one of side/templateName/templateId determines the template.
    ipcMain.handle('card:generate', async (_event, opts = {}) => {
        const { animalId, rescueId, templateName, templateId, side } = opts;

        const animal = db.getAnimalById(animalId);
        if (!animal) throw new Error(`Animal ${animalId} not found`);

        const resolvedRescueId = rescueId || animal.rescue_id || 1;
        const rescue = db.getRescueById(resolvedRescueId);

        const storedTraits = db.getAnimalAttributes(animal.id);
        const traits = buildTraits(animal, storedTraits);
        const params = buildParams(animal, rescue, traits);

        const { generateCardFront, generateCardBack, generateFromTemplate } = getCardGen();

        let outputPath;
        if (side === 'front') {
            outputPath = await generateCardFront(params);
        } else if (side === 'back') {
            outputPath = await generateCardBack(params);
        } else if (templateId) {
            const template = db.getTemplateById(templateId);
            if (!template) throw new Error(`Template ${templateId} not found`);
            outputPath = await generateFromTemplate(template, params);
        } else if (templateName) {
            const template = db.getTemplateByName(templateName);
            if (!template) throw new Error(`Template "${templateName}" not found`);
            outputPath = await generateFromTemplate(template, params);
        } else {
            throw new Error('card:generate requires one of side/templateId/templateName');
        }

        // Also return the parsed template config so the renderer can drive the
        // print dialog (paper size, orientation, page dimensions) without a
        // follow-up db lookup.
        let templateConfig = null;
        try {
            let tpl = null;
            if (templateId) tpl = db.getTemplateById(templateId);
            else if (templateName) tpl = db.getTemplateByName(templateName);
            else if (side === 'front') tpl = db.getTemplateByName('card-front');
            else if (side === 'back') tpl = db.getTemplateByName('card-back');
            if (tpl && tpl.config) {
                templateConfig = typeof tpl.config === 'string' ? JSON.parse(tpl.config) : tpl.config;
            }
        } catch (_) { /* non-fatal */ }

        return { outputPath, templateConfig };
    });
}

module.exports = { register };
