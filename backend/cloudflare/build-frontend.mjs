// Bundle frontend JS/CSS into single files so first load needs 3 requests
// (theme.js for no-flash, bundle.css, bundle.js) instead of 23.
// Run: node backend/cloudflare/build-frontend.mjs
import { readFileSync, writeFileSync } from "node:fs";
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
