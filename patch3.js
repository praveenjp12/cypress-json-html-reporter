const fs = require('fs');
const FILE = 'lib/HTMLReportGenerator.js';
let lines = fs.readFileSync(FILE, 'utf8').split('\n');

const startIndex = lines.findIndex(l => l.includes("let screenshotHTML = 'No Screenshot';"));
if (startIndex !== -1) {
    // find the end of the if(dataUrl) block
    const injectionIndex = startIndex + 5; // right after `        }`
    let injectLines = [
        "        let videoHTML = 'No Video';",
        "        if (test.status === 'FAILED' && test.video && test.video.startsWith('data:')) {",
        "          videoHTML = `\\<video class=\"video-thumb\" controls preload=\"none\">`.replace(/\\\\</g, '<')",
        "            + `\\n            <source src=\"\\${test.video}\" type=\"video/mp4\">`.replace(/\\\\\\$/g, '$')",
        "            + `\\n          </video>`;",
        "        }"
    ];

    // Actually, writing literal JS inside JS for template strings is confusing. 
    // Let's just create the string exactly how we want it:
    const videoCode = [
        "        let videoHTML = 'No Video';",
        "        if (test.status === 'FAILED' && test.video && test.video.startsWith('data:')) {",
        "          videoHTML = `\\<video class=\"video-thumb\" controls preload=\"none\">\\n            \\<source src=\"\\${test.video}\" type=\"video/mp4\">\\n          \\</video>`.replace(/\\\\</g, '<');",
        "        }"
    ];

    // We can also just use standard string concat for videoHTML
    const cleanVideoCode = [
        "        let videoHTML = 'No Video';",
        "        if (test.status === 'FAILED' && test.video && test.video.startsWith('data:')) {",
        "          videoHTML = '<video class=\"video-thumb\" controls preload=\"none\">\\n' +",
        "                      '  <source src=\"' + test.video + '\" type=\"video/mp4\">\\n' +",
        "                      '</video>';",
        "        }"
    ];

    lines.splice(injectionIndex, 0, ...cleanVideoCode);
    console.log("Injected video logic at line " + injectionIndex);
}

const tdIndex = lines.findIndex(l => l.includes("<td>\\${screenshotHTML}</td>") || l.includes("<td>\\$\\{screenshotHTML\\}</td>") || l.includes("<td>${screenshotHTML}</td>"));
if (tdIndex !== -1) {
    // Add the video td right after it
    // Wait, since I used array splice above, tdIndex might be shifted if I search from start. Let me search again.
}
fs.writeFileSync(FILE, lines.join('\n'), 'utf8');

// Now re-read and search for tdIndex to avoid offset issues
lines = fs.readFileSync(FILE, 'utf8').split('\n');
const tdIndex2 = lines.findIndex(l => l.includes("<td>\\${screenshotHTML}</td>") || l.includes("<td>\\$\\{screenshotHTML\\}</td>") || l.includes("<td>${screenshotHTML}</td>"));

if (tdIndex2 !== -1) {
    // The line looks like: "          <td>\${screenshotHTML}</td>"
    // I want to add "          <td>\${videoHTML}</td>" right after it.
    // Let's extract whitespace prefix to match indentation
    const match = lines[tdIndex2].match(/^(\\s*)/);
    const indent = match ? match[1] : '          ';
    // The exact string to insert needs to match how template literal handles the dollar sign
    // The existing line uses the actual characters: `\`, `$`, `{`, `s`, ...
    // Let's copy exactly the template interpolation format
    // In node, \ is escape, so we write '\\${videoHTML}'
    lines.splice(tdIndex2 + 1, 0, indent + "<td>\\${videoHTML}</td>");
    console.log("Injected video td at line " + (tdIndex2 + 1));
}

fs.writeFileSync(FILE, lines.join('\n'), 'utf8');
