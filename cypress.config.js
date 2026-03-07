const { defineConfig } = require("cypress");
const fs = require("fs");
const path = require("path");

const REPORTS_DIR = path.join(__dirname, "reports");
const SCREENSHOT_MAP_FILE = path.join(REPORTS_DIR, ".screenshot-map.json");
const VIDEO_MAP_FILE = path.join(REPORTS_DIR, ".video-map.json");

/** Ensure a directory exists. */
function ensureDir(dir) {
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

/** Read a JSON map file safely. */
function readMap(file) {
    if (!fs.existsSync(file)) return {};
    try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch (e) { return {}; }
}

module.exports = defineConfig({
    e2e: {
        reporter: "./lib/CypressJSONReporter.js",
        reporterOptions: {
            outputFile: "reports/test-report.json",
            screenshotOption: "always"
        },
        setupNodeEvents(on, config) {

            // ── Screenshot Map ────────────────────────────────────────────────────
            // Fires after EVERY screenshot (auto failure + manual cy.screenshot()).
            // Key = basename of the file without .png  e.g. "Suite -- Test (passed)"
            on("after:screenshot", (details) => {
                ensureDir(REPORTS_DIR);
                const map = readMap(SCREENSHOT_MAP_FILE);
                // Always use path basename so both automatic and manual screenshots
                // get a consistent, predictable key.
                const key = path.basename(details.path, ".png");
                map[key] = details.path;
                fs.writeFileSync(SCREENSHOT_MAP_FILE, JSON.stringify(map, null, 2));
                return details;
            });

            // ── Video Map ─────────────────────────────────────────────────────────
            // Fires after each spec finishes. If the spec had failures and a video
            // was recorded, we map each failing test's suite title → video path.
            on("after:spec", (spec, results) => {
                if (!results || !results.video || results.stats.failures === 0) return;
                ensureDir(REPORTS_DIR);
                const map = readMap(VIDEO_MAP_FILE);
                // Extract the top-level describe title (first element of title array)
                // for every failing test and map it to the video path.
                const failedSuites = new Set();
                (results.tests || []).forEach((test) => {
                    if (test.state === "failed" && test.title && test.title.length > 0) {
                        failedSuites.add(test.title[0]);
                    }
                });
                failedSuites.forEach((suite) => {
                    map[suite] = results.video;
                });
                fs.writeFileSync(VIDEO_MAP_FILE, JSON.stringify(map, null, 2));
            });
        },
        specPattern: "cypress/e2e/**/*.spec.js",
        supportFile: "cypress/support/e2e.js",
        video: true,
        screenshotsFolder: "reports/screenshots",
        videosFolder: "reports/videos"
    },
});

