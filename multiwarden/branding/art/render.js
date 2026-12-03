// Multiwarden: renders the Safari toolbar icons, the Windows installer sidebar and the macOS DMG
// background in multiwarden/branding. Run from this folder: `node render.js` (needs Playwright),
// then copy the PNGs into ../icons and ../desktop (installerSidebar.bmp: save sidebar.png as a
// 24-bit BMP). logo.svg is the white wordmark from multiwarden-logo.icon.ts.

const { chromium } = require("playwright");
const fs = require("fs");
const logo = fs.readFileSync("logo.svg", "utf8");
const markIcon = `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg"><rect width="100" height="100" rx="22" fill="#fff"/><circle cx="50" cy="42" r="15" fill="#4c46dd"/><path d="M42.5 50H57.5L62.5 80H37.5Z" fill="#4c46dd"/></svg>`;
const jobs = [
  ["safari18.png", 18, 18, 1, `<img src="safari.svg" style="width:18px;height:18px">`],
  ["safari18@2x.png", 18, 18, 2, `<img src="safari.svg" style="width:18px;height:18px">`],
  [
    "safari18_locked.png",
    18,
    18,
    1,
    `<img src="safari_locked.svg" style="width:18px;height:18px">`,
  ],
  [
    "safari18_locked@2x.png",
    18,
    18,
    2,
    `<img src="safari_locked.svg" style="width:18px;height:18px">`,
  ],
  [
    "sidebar.png",
    164,
    314,
    1,
    `<div style="width:164px;height:314px;background:linear-gradient(160deg,#5e5feb 0%,#4c46dd 55%,#34309c 100%);display:flex;flex-direction:column;align-items:center;padding-top:64px;box-sizing:border-box;gap:22px">
     <div style="width:72px;height:72px">${markIcon}</div>
     <div style="width:120px">${logo.replace("<svg ", '<svg style="width:120px;height:auto" ')}</div>
     <div style="font:500 11px/1.4 Inter,Segoe UI,sans-serif;color:#e2e2fd;text-align:center;padding:0 14px">All your vaults, working as one.</div></div>`,
  ],
  ["dmg.png", 540, 380, 1, null],
  ["dmg@2x.png", 540, 380, 2, null],
];
const dmg = `<div style="width:540px;height:380px;position:relative;overflow:hidden;background:radial-gradient(120% 90% at 0% 0%,#e2e2fd 0%,#f0f0fe 45%,#fafafa 100%)">
  <div style="position:absolute;left:-180px;top:-220px;width:520px;height:520px;border-radius:50%;border:1px solid #cacafb"></div>
  <div style="position:absolute;left:-120px;top:120px;width:480px;height:480px;border-radius:50%;border:1px solid #cacafb;background:rgba(202,202,251,.18)"></div>
  <svg style="position:absolute;left:236px;top:170px" width="54" height="30" viewBox="0 0 54 30"><path d="M2 15H50M38 4l12 11-12 11" fill="none" stroke="#1c1a48" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>
</div>`;
(async () => {
  const b = await chromium.launch();
  for (const [out, w, h, scale, body] of jobs) {
    const p = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: scale });
    fs.writeFileSync(
      "page.html",
      `<html><body style="margin:0;background:transparent">${body ?? dmg}</body></html>`,
    );
    await p.goto("file://" + process.cwd() + "/page.html");
    await p.waitForTimeout(300);
    await p.screenshot({ path: out, omitBackground: true });
    await p.close();
  }
  await b.close();
})();
