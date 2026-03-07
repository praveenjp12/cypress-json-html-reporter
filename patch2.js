const fs = require('fs');
const FILE = 'lib/HTMLReportGenerator.js';
let src = fs.readFileSync(FILE, 'utf8');

const OLD_RENDER = `        let screenshotHTML = 'No Screenshot';
        const dataUrl = embedScreenshot(test.screenshot);
        if (dataUrl) {
          screenshotHTML = \\\`<img src="\\\${dataUrl}" class="thumbnail" alt="Screenshot for \\\${escapeHtml(test.testName)}" onclick="openModal(this.src)">\\\`;
        }`;

// Note JS string literal uses \\ to output \
const OLD_TARGET = "        let screenshotHTML = 'No Screenshot';\n" +
    "        const dataUrl = embedScreenshot(test.screenshot);\n" +
    "        if (dataUrl) {\n" +
    "          screenshotHTML = `<img src=\"${dataUrl}\" class=\"thumbnail\" alt=\"Screenshot for ${escapeHtml(test.testName)}\" onclick=\"openModal(this.src)\">`;\n" +
    "        }";


const NEW_RENDER = "        let screenshotHTML = 'No Screenshot';\n" +
    "        const dataUrl = embedScreenshot(test.screenshot);\n" +
    "        if (dataUrl) {\n" +
    "          screenshotHTML = `<img src=\"${dataUrl}\" class=\"thumbnail\" alt=\"Screenshot for ${escapeHtml(test.testName)}\" onclick=\"openModal(this.src)\">`;\n" +
    "        }\n" +
    "        let videoHTML = 'No Video';\n" +
    "        if (test.status === 'FAILED' && test.video && test.video.startsWith('data:')) {\n" +
    "          videoHTML = `<video class=\"video-thumb\" controls preload=\"none\">\n" +
    "            <source src=\"${test.video}\" type=\"video/mp4\">\n" +
    "          </video>`;\n" +
    "        }";

const OLD_ROW = "          <td>${screenshotHTML}</td>\n        </tr>`;";
const NEW_ROW = "          <td>${screenshotHTML}</td>\n          <td>${videoHTML}</td>\n        </tr>`;";

let modified = false;

// We dynamically construct the string with backslashes to match exactly what's in the file
// The file has \${dataUrl} effectively
const search1 = "        let screenshotHTML = 'No Screenshot';\n" +
    "        const dataUrl = embedScreenshot(test.screenshot);\n" +
    "        if (dataUrl) {\n" +
    "          screenshotHTML = `\\<img src=\"\\${dataUrl}\" class=\"thumbnail\" alt=\"Screenshot for \\${escapeHtml(test.testName)}\" onclick=\"openModal(this.src)\">`;\n" +
    "        }".replace(/\\</g, '<');

const replace1 = search1 + "\n" +
    "        let videoHTML = 'No Video';\n" +
    "        if (test.status === 'FAILED' && test.video && test.video.startsWith('data:')) {\n" +
    "          videoHTML = `\\<video class=\"video-thumb\" controls preload=\"none\">\n" +
    "            <source src=\"\\${test.video}\" type=\"video/mp4\">\n" +
    "          </video>`;\n" +
    "        }".replace(/\\</g, '<');

if (src.includes(search1)) {
    src = src.replace(search1, replace1);
    console.log("Replaced block 1");
    modified = true;
} else {
    console.log("Could not find block 1");
}

const search2 = "          <td>\\${screenshotHTML}</td>\n        </tr>`;";
const replace2 = "          <td>\\${screenshotHTML}</td>\n          <td>\\${videoHTML}</td>\n        </tr>`;";

if (src.includes(search2)) {
    src = src.replace(search2, replace2);
    console.log("Replaced block 2");
    modified = true;
} else {
    console.log("Could not find block 2");
}

if (modified) {
    fs.writeFileSync(FILE, src, 'utf8');
}
