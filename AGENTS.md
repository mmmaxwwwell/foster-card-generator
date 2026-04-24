# Agent Documentation

This document provides context for AI agents working on the Foster Card Generator codebase.

## Purpose

Desktop application (Electron) for animal rescue organizations to create printable promotional materials for foster animals. Supports multiple output formats:
- **Trading Cards** - Print on Avery 8471 business card templates (10 per sheet) at 360 DPI
- **Adoption Flyers** - Full-page 8.5" × 11" portrait flyers with large photos and custom attributes

## Architecture

```
Main Process (main.js)          Renderer Process (app/resources/js/app.js)
├── IPC handlers                ├── UI/DOM manipulation
├── Database access (sql.js)    ├── Form handling
├── Web scraping (Puppeteer)    └── Calls main via IPC
├── Card generation
└── Printing (platform-specific)
```

**Why Electron?** Cross-platform desktop app with shared JS codebase.

**Why sql.js?** Pure JavaScript SQLite - no native binding compilation issues in Electron.

**Why IPC separation?** Puppeteer requires main process; prevents renderer crashes.

## Key Directories

| Directory | Purpose |
|-----------|---------|
| `app/` | Main application code |
| `app/resources/` | UI (HTML, CSS, JS for renderer) |
| `app/db/` | Database module and migrations |
| `app/db/migrations/` | Database migration files (timestamped) |
| `app/templates/` | Handlebars HTML templates for output generation |
| `app/templates/cards/` | Built-in business card templates (card-front, card-back) |
| `docs/` | Documentation and GitHub Pages website |

## Code Boundaries

### Database (`app/db.js`, `app/db/`)
All SQL execution, migrations, and BLOB handling. Never accessed directly from renderer - always via IPC.

### Scrapers (`app/scrape-*.js`)
Two independent implementations for different sites:
- **Wagtopia**: `scrape-url-wagtopia.js`, `scrape-list-wagtopia.js` - Puppeteer-based, JS-heavy pages
- **Adoptapet**: `scrape-url-adoptapet.js`, `scrape-list-adoptapet.js` - Cheerio-based, table HTML parsing

Both scrapers extract all available photo URLs from adoption profiles, stored as JSON array in `photo_urls` column.

**Why two scrapers?** Sites have completely different DOM structures.

### Card Generation (`app/generate-card-cli.js`)
Renders HTML templates via Puppeteer at 360 DPI (deviceScaleFactor = 3.75). Returns PNG path.

### Printing (`app/print-windows.js`, `main.js`)
- **Windows**: PowerShell with .NET `System.Drawing.Printing` APIs for silent printing with calibration support
- **Linux/macOS**: Electron's `webContents.print()` API

**Why calibration?** Printers vary; ensures cards align with pre-cut Avery templates.

## Database Schema

Six tables:
- `rescues` - Rescue organizations with logos (BLOB storage)
- `animals` - Animal records with portraits, bio text, custom attributes (JSON), and photo URLs (JSON array of all available photos from adoption website)
- `print_profiles` - Saved printer configurations with calibration data
- `templates` - Card/flyer templates (HTML + config JSON)
- `settings` - Key-value storage for app settings (e.g., OpenAI API key)
- `schema_migrations` - Migration tracking

Logos and portraits stored as BLOBs - eliminates file path dependencies.

See [docs/TEMPLATES.md](docs/TEMPLATES.md) for template system documentation.

## Critical Files

| File | Lines | Role |
|------|-------|------|
| `main.js` | ~500 | Electron main process, all IPC handlers |
| `app/db.js` | ~800 | Database abstraction layer (animals, rescues, templates, settings) |
| `app/generate-card-cli.js` | ~500 | Template-based HTML to PNG rendering via Puppeteer |
| `app/print-windows.js` | ~900 | Windows printing with calibration |
| `app/resources/js/app.js` | ~3100 | Renderer UI (Preact + HTM components) |
| `app/paths.js` | ~50 | Cross-platform path resolution |

## NixOS Integration

### Why Nix?
Reproducible builds with deterministic dependencies. Electron + Puppeteer + Sharp require many system libraries.

### Updating npm packages for NixOS

After modifying `package.json`:

```bash
# 1. Update package-lock.json
npm install

# 2. Refresh the Nix npm deps hash
./scripts/update-npm-hash.sh

# 3. Verify build
nix build
```

The hash covers the entire npm dep tree derived from `package-lock.json`. `buildNpmPackage` verifies every fetched tarball against it.

### Key Nix Files

| File | Purpose |
|------|---------|
| `flake.nix` | Nix configuration, packages, dev shell. `npmDepsHash` pins the entire npm dep tree |
| `scripts/update-npm-hash.sh` | Refreshes `npmDepsHash` in `flake.nix` after `package-lock.json` changes |

### Environment Variables (NixOS)
- `PUPPETEER_EXECUTABLE_PATH`: Points to system Chromium
- `PUPPETEER_SKIP_DOWNLOAD`: Prevents Puppeteer downloading Chrome
- `LD_LIBRARY_PATH`: Electron runtime libraries

## Development Patterns

### IPC Communication
```javascript
// Main process
ipcMain.handle('action-name', async (event, data) => {
    try {
        return { success: true, data: result };
    } catch (error) {
        return { success: false, error: error.message };
    }
});

// Renderer process
const result = await ipcRenderer.invoke('action-name', data);
```

### Adding a New Scraper
1. Create `app/scrape-url-{sitename}.js` and `app/scrape-list-{sitename}.js`
2. Add IPC handlers in `main.js`
3. Add rescue entry with `scraper_type` in database seeds
4. Update UI to expose new scraper option

### Adding Database Migrations
1. Create `app/db/migrations/YYYYMMDDHHMMSS_description.js`
2. Export `up(db)` and `down(db)` functions
3. Migrations run automatically on startup

### Adding a New Template
1. Create HTML file in `app/templates/` using Handlebars syntax
2. Add migration to seed template into `templates` table with config JSON
3. Template must have element with `id="page"` for screenshot capture
4. Use `{{#repeat N}}` helper to repeat card content N times
5. See [docs/TEMPLATES.md](docs/TEMPLATES.md) for full documentation

## Pre-Release Checklist

1. Update version in `package.json`
2. Update npm packages if needed: `npm update`
3. Refresh Nix npm deps hash if package-lock.json changed (see above)
4. Verify NixOS build: `nix build`
5. **Review this document for accuracy**
6. Run `npm run build:win` for Windows installer (same command used in CI)
7. Verify build artifacts exist in `dist/` folder
8. Test on clean Windows install
9. Check GitHub **Security → Code scanning** tab — no new high/critical findings introduced since last release
10. Run `npm run security` locally and review `test-logs/security/` for any regressions

## CI/CD and Security Scanning

Three GitHub Actions workflows run on every PR and push to `main`:

| Workflow | Trigger | Purpose |
|----------|---------|---------|
| `ci.yml` | PR + push | Security scans, Linux/Windows debug builds, E2E tests |
| `codeql.yml` | PR + push + weekly cron | Deep JS/TS dataflow analysis (security-extended queries) |
| `scorecard.yml` | push to main + weekly cron | OpenSSF supply-chain posture grading |
| `release.yml` | push to main + tags | Release-only: signed builds, GitHub Releases |

### Scanners in `ci.yml`

| Scanner | Catches | Auth |
|---------|---------|------|
| **Trivy** | npm CVEs, SBOM (CycloneDX) | none |
| **OSV-Scanner** | Supplemental CVE DB | none |
| **Semgrep** | SAST patterns (`p/default`, `p/javascript`, `p/nodejs`, `p/secrets`) | none |
| **Gitleaks** | Committed secrets | none |
| **npm audit** | Ecosystem CVEs | none |
| **GitHub Dependency Review** | Vulnerable deps introduced by PRs | none |
| **Electronegativity** | Electron-specific misconfig (`nodeIntegration`, `contextIsolation`, CSP, etc.) | none |
| **actionlint** | Workflow file syntax, action pin checks | none |
| **Snyk** | Reachability-filtered CVEs + auto-fix PRs (public repo free tier) | `SNYK_TOKEN` secret |

All SARIF-capable scanners upload to the repo's **Security → Code scanning** tab. The Snyk steps auto-skip when `SNYK_TOKEN` is unset.

### Local scanning

`npm run security` runs the same scanners locally, writing JSON output to `test-logs/security/`. Individual scanners are available as `npm run security:<scanner>` (trivy, semgrep, gitleaks, osv, audit, electronegativity, snyk). The devShell in `flake.nix` provides all scanner binaries, so `nix develop --command npm run security` is the standard entry point.

### Suppressions

- **Gitleaks** — `.gitleaks.toml` scopes scans away from `dist/` (build output) and `example page/` (scraped HTML test fixtures).
- **Semgrep** — suppress individual findings with `// nosemgrep: <rule-id> -- <justification>` directly above the flagged line. Never suppress without a justification.

## Conventions

- **Files**: kebab-case (`scrape-url-wagtopia.js`)
- **Functions**: camelCase
- **Database columns**: snake_case
- **UI Framework**: Preact + HTM (lightweight React-like components)
- **Templates**: Handlebars with custom helpers (`{{#repeat}}`, `{{tilde}}`)

## External Dependencies (Windows)

| Dependency | Required | Purpose |
|------------|----------|---------|
| PowerShell 5.0+ | Yes | Printing functionality (included in Windows 10/11) |
| .NET Framework | Yes | Printing APIs via PowerShell (included in Windows) |
| Chrome or Edge | Recommended | Web scraping via Puppeteer; falls back to bundled Chromium (~200MB download) if neither found |

### Browser Detection (`app/browser-helper.js`)
Puppeteer checks these paths in order:
1. `C:\Program Files\Google\Chrome\Application\chrome.exe`
2. `C:\Program Files (x86)\Google\Chrome\Application\chrome.exe`
3. `%LOCALAPPDATA%\Google\Chrome\Application\chrome.exe`
4. `C:\Program Files\Microsoft\Edge\Application\msedge.exe`
5. `C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe`
6. Falls back to bundled Chromium if none found

### What's NOT Required
- **SumatraPDF** - Not used; printing is handled via PowerShell
- **ImageMagick/GraphicsMagick** - Not used; image processing via Sharp npm package
- **External database** - Not used; sql.js is pure JavaScript SQLite
- **GIMP** - Only used on Linux/macOS for image editing

## Key Features

### Template System
- Flexible Handlebars-based templates stored in database
- Built-in templates: `card-front`, `card-back`, `adoption-flyer`
- Custom templates can be created via UI or database API
- Preprocessing pipeline: QR code generation, boolean conversion, image preparation

### Settings System
- Key-value storage in `settings` table
- OpenAI API key for AI-powered attribute generation
- Settings modal with sub-modals for rescues, print profiles, and templates

### Animal Attributes
- `bio` field: Text description scraped from adoption profiles
- `attributes` field: JSON array of up to 16 custom traits
- AI-powered attribute generation from bio using OpenAI GPT-4 mini
- Custom attributes displayed on adoption flyer template

### AI Image Editing
- Edit animal photos using OpenAI's gpt-image-1 (DALL-E 3)
- Natural language prompts: "Make background a sunny park", "Remove the leash"
- Interactive workflow: generate, review, continue editing, or save
- Requires OpenAI API key configured in Settings

### Website Photo Selection
- Scrapers extract all available photos from adoption website profiles
- Photo URLs stored in `photo_urls` column as JSON array
- Photo Picker Modal allows users to choose from all available website photos
- Access via "Select from Website" button on animal portrait hover (when photos available)
- Selected photo is fetched, converted, and saved as the animal's portrait

## Known Limitations

- TypeScript config exists but code is JavaScript
- Limited test coverage (only `test-scraper-integration.js`)
- AI features require user to provide their own OpenAI API key
