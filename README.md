![The home page of FormForge: a form whose answers build a PDF form beside it](.github/screenshot.jpg)

# FormForge

**[formforge.deadlymind.com](https://formforge.deadlymind.com)**

FormForge makes PDFs that people can fill in, sign and send back. It covers the whole way of a form: making it, finding its boxes, setting it up, filling it in and collecting the answers. Everything happens in the browser, and no file is uploaded.

## What it can do

- **Make a form from a few ticks.** The home page is itself a form. What you tick and type there builds a real PDF form next to it, which you can sign, download or open in the editor. Or start with an empty page and draw the fields yourself: their names are printed beside them.
- **Find the boxes on a page.** Open a PDF, a scan or a photo. Lines, boxes, table cells, tick boxes and round buttons are found and marked in pencil, named after the words beside them where the page has text. Take one, or all of them.
- **Set up fields.** Text, paragraphs, tick boxes, questions with one answer, drop-down lists, signatures and printed text. Each has a name, a size in points and its own settings: required, read only, character limit, one box for each character, typeface, alignment, border, a hint and a first value. Fields snap to their neighbours, line up, copy to other pages and undo.
- **Set the order of the Tab key** by dragging the list of fields, or have it sorted into reading order.
- **Edit forms from other programs.** Their fields stay as they are, or can be taken over and changed.
- **Fill in and sign.** On the page itself or as a list of questions. A long answer is written smaller, so that nothing of it is cut off. Signatures are drawn or typed. A copy can be printed flat: its answers are then part of the page, and it has no boxes left to type in.
- **Collect what comes back.** Drop a pile of filled PDFs and get one table with every answer, with the missing ones marked. Forms that someone joined into one file are taken apart again. The table leaves as a spreadsheet (XLSX) that keeps every answer as it was written, as CSV, or by copy and paste.

It speaks 20 languages, including Arabic and Urdu from right to left, works offline once it has been loaded, has a dark theme, and can be used with the keyboard alone. PDFs may have up to 300 pages and 40 MB, with up to 250 new fields.

## Privacy

There is no server that could receive a file, no account and no tracking. Unfinished work is kept in the browser's own storage, so that a closed tab loses nothing. The privacy page lists what is stored and clears it.

A few things it does not do: it does not read handwriting or printed text from photos, its signatures are pictures and not digital certificates, it does not check who signed, and it does not run scripts inside PDFs.

## How it is built

A static site made with Next.js, React and strict TypeScript. [pdf-lib](https://github.com/Hopding/pdf-lib) reads and writes PDFs, [PDF.js](https://github.com/mozilla/pdf.js) shows them. Both load only when they are needed. The parts below are written for this project:

- **The finder** (`src/engine/find`) reads the drawing commands of a page, applies their transformations and reduces them to lines and boxes. A scan has no such commands, so its pixels are used: the paper is told from the ink tile by tile, the tilt is the angle at which the ink falls into the fewest rows, and long thin runs of ink are lines. This runs in a worker. Both ways end in the same marks, and one set of rules decides which of them are places to write in, and which words name them.
- **The writer** (`src/engine/write.ts`, `appearance.ts`) adds real AcroForm fields without redrawing the page, on pages that are turned or cropped as well, and writes the order of the Tab key into the file. Every answer gets a picture of itself, because many programs show nothing without one. Tests draw the finished pages and look for the ink (`seen.test.ts`).
- **Nothing left behind.** An answer that was changed or cleared is not only hidden: everything in the file that nothing leads to any more is dropped before it is saved (`src/engine/tidy.ts`).
- **Every script.** The fonts built into PDF readers know western letters only. Other scripts are painted with the fonts of the device, and the same text is laid over the picture unseen, so that it can be searched and copied.
- **Signatures** (`src/engine/ink.ts`) are outlines: thin where the hand was fast and thick where it was slow, stored in the PDF as a vector.
- **The table** (`src/engine/table.ts`, `xlsx.ts`) joins forms by the names of their fields, keeps questions that only some forms have in their place, and guards spreadsheets against answers that look like formulas.

The engine has no user interface in it and is tested on its own. The folders beside it are the pages: `src/home`, `src/editor`, `src/fill`, `src/collect` and `src/site` for the frame around them. `src/kit` is shared with the other apps of [Loadout](https://deadlymind.com/en/loadout).

## Development

Node.js 26.15.1 and npm 12:

```sh
npm ci
npm run dev      # http://localhost:3000
npm run check    # lint, types, unit tests and the static build
npm run e2e      # the built site in a real browser, with Playwright
```

The site is the content of `out/`. A push to `main` checks the project and publishes it as an archive with a SHA-256 checksum. No secrets are needed.
