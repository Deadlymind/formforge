// Letters that no built-in font has are painted as pictures. This lays the same
// text over them, unseen, so that it can still be found, copied and read aloud.
// The font has no shapes at all: it only says which letter each code stands for.
import {
  PDFArray,
  type PDFDocument,
  PDFHexString,
  PDFName,
  type PDFOperator,
  type PDFPage,
  type PDFRef,
  beginText,
  endText,
  popGraphicsState,
  pushGraphicsState,
  rotateAndSkewTextDegreesAndTranslate,
  setCharacterSqueeze,
  setFontAndSize,
  setTextRenderingMode,
  showText,
  TextRenderingMode,
} from "pdf-lib";

// Hebrew, Arabic and their relatives, without the digits, which run to the right everywhere.
const toLeft = /[\u0590-\u065f\u066a-\u06ef\u06fa-\u08ff\ufb1d-\ufdff\ufe70-\ufeff]/;
const toRight = /[\p{L}\p{N}]/u;
const reversed = (text: string) => [...text].reverse().join("");

/** Letters in the order in which they stand on the line, from left to right. */
export function visualOrder(line: string): string {
  if (!toLeft.test(line)) return line;
  const base = toLeft.test([...line].find((letter) => toLeft.test(letter) || toRight.test(letter)) ?? "");
  const runs: { left: boolean; text: string }[] = [];
  let between = "";
  for (const letter of line) {
    const left = toLeft.test(letter);
    if (!left && !toRight.test(letter)) {
      between += letter;
      continue;
    }
    const last = runs.at(-1);
    if (last?.left === left) {
      last.text += between + letter;
    } else {
      // Spaces and signs between two directions follow the line as a whole.
      if (between) runs.push({ left: base, text: between });
      runs.push({ left, text: letter });
    }
    between = "";
  }
  if (between) runs.push({ left: base, text: between });
  const turned = runs.map((run) => (run.left ? reversed(run.text) : run.text));
  return (base ? turned.reverse() : turned).join("");
}

/** Where a line stands. `turn` is the turn of its page in degrees. */
type Spot = { x: number; y: number; width: number; size: number; turn: number };
const perFont = 250;
export class UnseenText {
  private readonly doc: PDFDocument;
  private readonly codes = new Map<string, number>();
  private readonly fonts: PDFRef[] = [];
  constructor(doc: PDFDocument) {
    this.doc = doc;
  }

  /** Writes a line on a page, see below. */
  write(page: PDFPage, line: string, at: Spot): void {
    page.pushOperators(...this.lay(line, at, (font) => page.node.newFontDictionary("Unseen", font)));
  }

  /** What writes a line over the space from x to x + width, standing on y. `known` puts a font within reach, and says under which name. */
  lay(line: string, at: Spot, known: (font: PDFRef) => PDFName): PDFOperator[] {
    const letters = [...visualOrder(line)];
    if (!line.trim()) return [];
    // Readers put lines that run to the left back into the order of the text by themselves.
    const operators = [
      pushGraphicsState(),
      beginText(),
      setTextRenderingMode(TextRenderingMode.Invisible),
      // Every letter counts as half as wide as it is tall, and the line is stretched to fit.
      setCharacterSqueeze((at.width * 100) / (letters.length * at.size * 0.5)),
      rotateAndSkewTextDegreesAndTranslate(at.turn, 0, 0, at.x, at.y),
    ];
    let run = "";
    let font = -1;
    const flush = () => {
      if (!run) return;
      operators.push(setFontAndSize(known(this.font(font)), at.size), showText(PDFHexString.of(run)));
      run = "";
    };
    for (const letter of letters) {
      const code = this.codes.get(letter) ?? this.codes.size;
      this.codes.set(letter, code);
      const book = Math.floor(code / perFont);
      if (book !== font) flush();
      font = book;
      run += ((code % perFont) + 1).toString(16).padStart(2, "0");
    }
    flush();
    operators.push(endText(), popGraphicsState());
    return operators;
  }

  private font(index: number): PDFRef {
    this.fonts[index] ??= this.doc.context.nextRef();
    return this.fonts[index];
  }

  /** Writes the fonts, once every letter is known. */
  finish(): void {
    const { context } = this.doc;
    if (!this.fonts.length) return;
    const blank = context.register(context.stream("500 0 d0"));
    this.fonts.forEach((ref, index) => {
      const letters = [...this.codes].filter(([, code]) => Math.floor(code / perFont) === index).map(([letter]) => letter);
      const hex = (text: string) => Array.from({ length: text.length }, (_, at) => text.charCodeAt(at).toString(16).padStart(4, "0")).join("");
      const lines = letters.map((letter, at) => `<${(at + 1).toString(16).padStart(2, "0")}> <${hex(letter)}>`);
      const blocks: string[] = [];
      for (let at = 0; at < lines.length; at += 100) blocks.push(`${Math.min(100, lines.length - at)} beginbfchar\n${lines.slice(at, at + 100).join("\n")}\nendbfchar`);
      const map = `/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n/CMapName /Unseen def\n/CMapType 2 def\n1 begincodespacerange\n<00> <ff>\nendcodespacerange\n${blocks.join("\n")}\nendcmap\nCMapName currentdict /CMap defineresource pop\nend\nend`;
      const names = PDFArray.withContext(context);
      names.push(context.obj(1));
      const widths = PDFArray.withContext(context);
      for (const _ of letters) {
        names.push(PDFName.of("none"));
        widths.push(context.obj(500));
      }
      context.assign(
        ref,
        context.obj({
          Type: "Font",
          Subtype: "Type3",
          FontBBox: [0, -200, 500, 800],
          FontMatrix: [0.001, 0, 0, 0.001, 0, 0],
          CharProcs: { none: blank },
          Encoding: { Type: "Encoding", Differences: names },
          FirstChar: 1,
          LastChar: letters.length,
          Widths: widths,
          Resources: {},
          ToUnicode: context.register(context.flateStream(map)),
        }),
      );
    });
  }
}
