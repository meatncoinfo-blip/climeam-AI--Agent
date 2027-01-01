// Bundle frontend JS/CSS into single files so first load needs 3 requests
// (theme.js for no-flash, bundle.css, bundle.js) instead of 23.
// Run: node backend/cloudflare/build-frontend.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "frontend");
const jsFiles = [
  "assets/js/i18n.js", "shared/index.js", "shared/slots.js", "shared/agent.js",
  "shared/industries.js", "shared/invoice.js", "shared/billing.js", "shared/customize.js",
  "assets/js/core.js", "assets/js/custom.js", "assets/js/demo-api.js", "assets/js/site.js",
  "assets/js/account.js", "assets/js/pay.js", "assets/js/client.js", "assets/js/customize.js",
  "assets/js/admin.js", "assets/js/start.js",
];
const cssFiles = ["assets/css/fonts.css", "assets/css/app.css", "assets/css/premium.css", "assets/css/dashboard.css"];
const js = jsFiles.map(f => `/* ${f} */\n` + readFileSync(join(root, f), "utf8")).join("\n;\n");
const css = cssFiles.map(f => `/* ${f} */\n` + readFileSync(join(root, f), "utf8")).join("\n");
writeFileSync(join(root, "assets/js/bundle.js"), js);
writeFileSync(join(root, "assets/css/bundle.css"), css);
console.log("bundle.js", js.length, "bytes from", jsFiles.length, "files");
console.log("bundle.css", css.length, "bytes from", cssFiles.length, "files");

// Stamp HTML with the release version + content hashes. Assets are served
// immutable for a year, so reusing ?v=<old> after a release makes browsers
// run the old bundle against the new API (v0.8.1 shipped ?v=0.8.0: custom
// domain kept the old JS, pages.dev got the new one). Hash URLs cannot drift.
const version = readFileSync(join(root, "..", "VERSION"), "utf8").trim();
const apiVersion = (readFileSync(join(root, "..", "backend/cloudflare/src/api.js"), "utf8").match(/VERSION = "([^"]+)"/) || [])[1];
if (!apiVersion || !apiVersion.startsWith(version + "-")) throw new Error(`VERSION ${version} does not match api VERSION ${apiVersion}`);
const hash = (text) => createHash("sha256").update(text).digest("hex").slice(0, 10);
const stamps = {
  "assets/js/bundle.js": `${version}-${hash(js)}`,
  "assets/css/bundle.css": `${version}-${hash(css)}`,
  "assets/js/theme.js": `${version}-${hash(readFileSync(join(root, "assets/js/theme.js"), "utf8"))}`,
};
for (const page of ["index.html", "admin.html"]) {
  let html = readFileSync(join(root, page), "utf8");
  for (const [asset, stamp] of Object.entries(stamps))
    html = html.replaceAll(`/${asset}?v=`, `/${asset}?v=${stamp}&x=`).replace(new RegExp(`(/${asset.replaceAll("/", "\\/")}\\?v=[^"&]+)&x=[^"]*`, "g"), "$1");
  html = html.replace(/(\/assets\/fonts\/[^"?]+\?v=)[^"]+/g, `$1${version}`);
  html = html.replace(/(<meta name="climeam-version" content=")[^"]+(")/, `$1${apiVersion}$2`);
  writeFileSync(join(root, page), html);
  console.log(page, "stamped", apiVersion, stamps);
}
