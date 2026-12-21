// Copies the PDF.js worker and its runtime data (CMaps, standard fonts, wasm
// decoders, ICC profiles) from node_modules into public/pdfjs so they are
// served from the same origin and always match the installed pdfjs-dist version.
import { cpSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const require = createRequire(import.meta.url);
const pkgDir = path.dirname(require.resolve("pdfjs-dist/package.json"));
const { version } = require("pdfjs-dist/package.json");
const outDir = path.resolve("public", "pdfjs");


mkdirSync(outDir, { recursive: true });

cpSync(
  path.join(pkgDir, "build", "pdf.worker.min.mjs"),
  path.join(outDir, "pdf.worker.min.mjs"),
);
for (const dir of ["cmaps", "standard_fonts", "wasm", "iccs"]) {
  const src = path.join(pkgDir, dir);
  if (existsSync(src)) cpSync(src, path.join(outDir, dir), { recursive: true });
}
writeFileSync(path.join(outDir, "VERSION"), `${version}\n`);
console.log(`[pdfjs] copied worker and assets for pdfjs-dist ${version} -> public/pdfjs`);
