import { CaseSensitive, CircleDot, type LucideIcon, Signature, SquareCheckBig, SquareChevronDown, TextCursorInput, TextInitial } from "lucide-react";
import type { Kind } from "@/engine/model";

/** Every kind with its icon and the word for it. */
export const kindLook: Readonly<Record<Kind, { icon: LucideIcon; title: string }>> = {
  Text: { icon: TextCursorInput, title: "Text" },
  Paragraph: { icon: TextInitial, title: "Paragraph" },
  Checkbox: { icon: SquareCheckBig, title: "Checkbox" },
  Radio: { icon: CircleDot, title: "Pick one" },
  Dropdown: { icon: SquareChevronDown, title: "Dropdown" },
  Signature: { icon: Signature, title: "Signature" },
  Label: { icon: CaseSensitive, title: "Printed text" },
};
