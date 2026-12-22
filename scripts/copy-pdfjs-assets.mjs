// Puts what PDF.js loads while it runs into public/, so that it comes from the
// same site and always fits the installed version. The worker, the standard
// fonts and the picture decoders go under /workers/, which the service worker
// keeps for offline use. The large tables for East Asian fonts do not.
import { cpSync, mkdirSync, readdirSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const require = createRequire(import.meta.url);
const from = path.dirname(require.resolve("pdfjs-dist/package.json"));
const { version } = require("pdfjs-dist/package.json");
const kept = path.resolve("public/workers/pdfjs");
const rest = path.resolve("public/pdfjs");
for (const folder of [kept, rest]) {
  rmSync(folder, { recursive: true, force: true });
  mkdirSync(folder, { recursive: true });
}

cpSync(path.join(from, "build/pdf.worker.min.mjs"), path.join(kept, "pdf.worker.min.mjs"));
cpSync(path.join(from, "standard_fonts"), path.join(kept, "standard_fonts"), { recursive: true });
mkdirSync(path.join(kept, "wasm"));
// Scripts inside PDFs are never run here, so their engine stays out.
for (const name of readdirSync(path.join(from, "wasm"))) if (!/quickjs/i.test(name)) cpSync(path.join(from, "wasm", name), path.join(kept, "wasm", name));
for (const folder of ["cmaps", "iccs"]) cpSync(path.join(from, folder), path.join(rest, folder), { recursive: true });
console.log(`[pdfjs] copied the worker and data of pdfjs-dist ${version}`);
