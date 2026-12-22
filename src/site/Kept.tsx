"use client";
// Shows what this site has stored in this browser, and clears it.
import { Trash2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { plural, t } from "@/i18n";
import { readableSize, readKey, removeKey, toast, writeKey } from "@/kit";
import { saved } from "@/lib/handoff";
import { useLocale } from "@/use-locale";

type Entry = { key: string; value: unknown };
type Saved = { value?: { name?: string; bytes?: Uint8Array; replies?: unknown[] } };

/** What each stored thing is, in words. */
function described({ key, value }: Entry): { title: string; detail: string } {
  const { name, bytes, replies } = (value as Saved).value ?? {};
  const title =
    key === "order"
      ? t("The form on the home page")
      : key === "editor" || key === "editor-file"
        ? t("The PDF in the editor")
        : key === "fill"
          ? t("The form you are filling in")
          : key === "collect"
            ? t("The forms you collected")
            : t("Work on its way to another page");
  const detail = replies ? plural(replies.length, "{count} form", "{count} forms") : [name, bytes ? readableSize(bytes.length) : ""].filter(Boolean).join(", ");
  return { title, detail };
}

export function Kept() {
  useLocale();
  const [entries, setEntries] = useState<Entry[] | null>(null);
  const look = useCallback(async () => {
    const found = await Promise.all(saved.map(async (key) => ({ key, value: await readKey(key).catch(() => undefined) })));
    setEntries(found.filter((one) => one.value !== undefined));
  }, []);
  useEffect(() => void look(), [look]);

  const clear = async () => {
    const before = entries ?? [];
    await Promise.all(saved.map((key) => removeKey(key).catch(() => undefined)));
    await look();
    toast(t("The saved work is cleared."), {
      action: {
        label: t("Undo"),
        onClick: () => void Promise.all(before.map(({ key, value }) => writeKey(key, value))).then(look),
      },
    });
  };
  // The fields of the editor and the file below them are one thing to people.
  const shown = entries?.filter((one) => one.key !== "editor") ?? [];
  return (
    <>
      {shown.length ? (
        <ul className="kept" data-user-content="">
          {shown.map((entry) => {
            const { title, detail } = described(entry);
            return (
              <li key={entry.key}>
                <span>{title}</span>
                <span className="typed">{detail}</span>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="kept kept-none">{entries ? t("Nothing is saved at the moment.") : t("Looking…")}</p>
      )}
      <button type="button" className="btn" onClick={() => void clear()} disabled={!entries?.length}>
        <Trash2 size={18} aria-hidden="true" />
        Clear saved work
      </button>
    </>
  );
}
