"use client";
// One input for a field of a PDF. It looks the same on the page and in the list
// of questions, only its frame differs.
import { PenLine } from "lucide-react";
import { useId } from "react";
import type { Signature } from "@/engine/fill";
import { inkFrame } from "@/engine/ink";
import { isChoice } from "@/engine/table";
import { plural, t } from "@/i18n";
import { toast } from "@/kit";
import { type Answering, answerTo, idOf, isCut, isMissing, type Question, wordsIn } from "./form";

export type InputProps = {
  question: Question;
  answering: Answering;
  answer: (key: string, value: string[]) => void;
  sign: (question: Question) => void;
  /** Which of its places on the pages this is. */
  place?: number;
  /** Mark in red what is missing, or too long. */
  strict: boolean;
};

function SignatureInk({ signature }: { signature: Signature }) {
  if ("typed" in signature) return <span className="signature-typed">{signature.typed}</span>;
  const { x, y, w, h } = inkFrame(signature.path);
  return (
    <svg className="signature-ink" viewBox={`${x} ${y} ${w} ${h}`} preserveAspectRatio="xMinYMid meet" aria-hidden="true">
      <path d={signature.path} />
    </svg>
  );
}

export function FieldInput({ question, answering, answer, sign, place = 0, strict }: InputProps) {
  const list = useId();
  const { kind, key: name, title, options, required, readOnly, limit, comb, secret, open } = question;
  const value = answerTo(question, answering);
  const missing = (strict && (isMissing(question, answering) || isCut(question, answering))) || undefined;
  const shared = {
    id: idOf(question, place),
    "aria-label": title,
    "aria-required": required || undefined,
    "aria-invalid": missing,
    title: title,
    disabled: readOnly,
  };
  if (kind === "Signature") {
    const signature = answering.signatures[name];
    const typed = signature && "typed" in signature ? `, ${signature.typed}` : "";
    return (
      <button type="button" id={shared.id} title={title} disabled={readOnly} data-missing={missing} className="fill-sign" aria-label={signature ? `${t("{label}: signed", { label: title })}${typed}` : `${t("Sign here")}: ${title}`} onClick={() => sign(question)}>
        {signature ? (
          <SignatureInk signature={signature} />
        ) : (
          <>
            <PenLine size={16} aria-hidden="true" />
            <span>{t("Sign here")}</span>
          </>
        )}
      </button>
    );
  }
  if (kind === "Checkbox" || kind === "Radio") {
    const state = question.places[place]?.state ?? options[0]?.value ?? "Yes";
    const says = isChoice(question) ? (options.find((one) => one.value === state)?.label ?? state) : "";
    return (
      <input
        {...shared}
        type={kind === "Radio" ? "radio" : "checkbox"}
        name={name}
        aria-label={says ? `${title}: ${says}` : title}
        checked={value[0] === state}
        onChange={(event) => answer(name, event.currentTarget.checked ? [state] : [])}
        // A choice can be taken back, which plain radio buttons do not allow.
        onClick={() => (kind === "Radio" && value[0] === state ? answer(name, []) : undefined)}
      />
    );
  }
  if (kind === "Dropdown" && !open) {
    return (
      <select {...shared} value={value[0] ?? ""} onChange={(event) => answer(name, event.currentTarget.value ? [event.currentTarget.value] : [])}>
        <option value="" />
        {options.map((one) => (
          <option key={one.value} value={one.value}>
            {one.label}
          </option>
        ))}
      </select>
    );
  }
  if (kind === "List") {
    return (
      <select {...shared} multiple={open} size={Math.max(2, Math.min(6, options.length))} value={open ? [...value] : (value[0] ?? "")} onChange={(event) => answer(name, [...event.currentTarget.selectedOptions].map((one) => one.value))}>
        {options.map((one) => (
          <option key={one.value} value={one.value}>
            {one.label}
          </option>
        ))}
      </select>
    );
  }
  // A list that takes other answers too shows words, but may stand for codes.
  const text = wordsIn(question, answering);
  const change = (next: string) => {
    const listed = options.find((one) => one.label === next)?.value;
    const letters = [...next];
    const isLong = listed === undefined && !!limit && letters.length > limit;
    if (isLong) toast(plural(limit, "This box takes {count} letter, and no more", "This box takes {count} letters, and no more"), { id: "limit" });
    answer(name, next ? [listed ?? (isLong ? letters.slice(0, limit).join("") : next)] : []);
  };
  if (kind === "Paragraph") return <textarea {...shared} dir="auto" value={text} onChange={(event) => change(event.currentTarget.value)} />;
  return (
    <>
      <input {...shared} type={secret ? "password" : "text"} dir={comb ? undefined : "auto"} autoComplete="off" spellCheck={false} list={kind === "Dropdown" ? list : undefined} value={text} onChange={(event) => change(event.currentTarget.value)} />
      {kind === "Dropdown" ? (
        <datalist id={list}>
          {options.map((one) => (
            <option key={one.value} value={one.label} />
          ))}
        </datalist>
      ) : null}
    </>
  );
}
