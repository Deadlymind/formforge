"use client";
// Shows what this site has stored in this browser, and clears it.
import { Trash2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { plural, t } from "@/i18n";
import { readableSize, readKey, removeKeys, toast, writeKeys } from "@/kit";
import { type Drawer, drawerOf } from "@/lib/files";
import { saved } from "@/lib/handoff";
import { noteWork } from "@/lib/returning";
import { useLocale } from "@/use-locale";

type Entry = { key: string; value: unknown };
type Line = { title: string; detail?: string };

const files = (drawer: unknown, title: string): Line[] => (drawer as Drawer).map(({ file }) => ({ title, detail: `${file.name}, ${readableSize(file.bytes.length)}` }));
/** What a stored thing is, in words. A file and what was written into it are one thing to people. */
function described({ key, value }: Entry): Line[] {
  if (key === drawerOf("editor")) return files(value, t("The PDF in the editor"));
  if (key === drawerOf("fill")) return files(value, t("The form you are filling in"));
  if (/^(?:editor|fill)(?:~|$)/.test(key)) return [];
  const { title, replies } = (value as { value?: { title?: string; replies?: unknown[] } }).value ?? {};
  if (replies) return [{ title: t("The forms you collected"), detail: plural(replies.length, "{count} form", "{count} forms") }];
  return [title === undefined ? { title: t("Work on its way to another page") } : { title: t("The form on the home page"), detail: title }];
}

export function Kept() {
  useLocale();
  const [entries, setEntries] = useState<Entry[] | null>(null);
  const look = useCallback(async () => {
    const found = (await Promise.all(saved.map(async (key) => ({ key, value: await readKey(key).catch(() => undefined) })))).filter((one) => one.value !== undefined);
    setEntries(found);
    return found;
  }, []);
  useEffect(() => void look(), [look]);

  const clear = async () => {
    const before = entries ?? [];
    await removeKeys(saved).catch(() => undefined);
    if ((await look()).length) return;
    for (const tool of ["editor", "fill", "collect"] as const) noteWork(tool, false);
    const restore = () => writeKeys(before.map(({ key, value }) => [key, value])).then(look, look);
    toast(t("The saved work is cleared."), { action: { label: t("Undo"), onClick: () => void restore() } });
  };
  const lines = entries?.flatMap(described) ?? [];
  return (
    <>
      {lines.length ? (
        <ul className="kept" data-user-content="">
          {lines.map(({ title, detail }, at) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: two files may have the same name, and none of the lines moves
            <li key={at}>
              <span>{title}</span>
              <span className="typed">{detail}</span>
            </li>
          ))}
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
