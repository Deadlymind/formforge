"use client";
import { ClipboardList, FileUp, PenLine } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { browserPen } from "@/engine/paint";
import { rtl, t } from "@/i18n";
import { toast, useDraft, useIntake } from "@/kit";
import { hand } from "@/lib/handoff";
import { planWords } from "@/lib/words";
import { useComposed } from "@/ui/Paper";
import { useLocale } from "@/use-locale";
import { Lamp } from "./Lamp";
import { OrderForm } from "./OrderForm";
import { firstOrder, type Order, planOf } from "./order";
import { Returns } from "./Returns";
import type { Made } from "./use-issued";
import "./home.css";

export function Home() {
  const lang = useLocale();
  // Until something is changed, the example speaks the language of the page.
  const [own, setOwn] = useState<Order | null>(null);
  const [example, setExample] = useState<Order>(firstOrder);
  // biome-ignore lint/correctness/useExhaustiveDependencies: written again in another language
  useEffect(() => setExample(firstOrder()), [lang]);
  const order = own ?? example;
  const plan = planOf(order);
  const composed = useComposed(plan, planWords(plan), browserPen.measure, rtl());
  useDraft<Order>("order", own, setOwn);
  const change = useCallback((part: Partial<Order>) => setOwn((before) => ({ ...(before ?? firstOrder()), ...part })), []);
  const [made, setMade] = useState<Made | null>(null);

  const refused = () => toast.error(t("This browser refuses to store anything. Open the editor and choose the file there."));
  const intake = useIntake({
    accept: ".pdf,.png,.jpg,.jpeg,.webp",
    dropText: t("Drop the form to look for its boxes"),
    onFiles: ([file]) => void hand("editor", { file }).catch(refused),
  });

  return (
    <div className="home">
      {intake.field}
      <OrderForm order={order} composed={composed} change={change} attach={intake.pick} onMade={setMade} />
      <Lamp />
      <Returns composed={composed} made={made?.composed === composed ? made : null} />
      <section className="finish">
        <h2>Got a form already?</h2>
        <button type="button" className="finish-attach" onClick={intake.pick}>
          <FileUp size={34} strokeWidth={1.75} aria-hidden="true" />
          <strong>Attach it here</strong>
          <span>A PDF, or a photo or scan as PNG, JPG or WebP. Up to 40&nbsp;MB and 300&nbsp;pages.</span>
        </button>
        <a href="/fill/">
          <PenLine size={24} strokeWidth={1.75} aria-hidden="true" />
          <strong>Fill in a form you were sent</strong>
          <span>Type, tick and sign on the page, then save a copy.</span>
        </a>
        <a href="/collect/">
          <ClipboardList size={24} strokeWidth={1.75} aria-hidden="true" />
          <strong>Collect forms that came back</strong>
          <span>Many files in, one table out.</span>
        </a>
      </section>
    </div>
  );
}
