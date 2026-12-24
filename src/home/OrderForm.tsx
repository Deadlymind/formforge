"use client";
// The pitch of this site is a form. Whatever is ticked and typed here builds
// the PDF beside it, with the same engine that the editor uses.
import { Download, FileUp, PencilRuler, ScanText } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { Ask, Composed } from "@/engine/compose";
import { browserPen } from "@/engine/paint";
import { t } from "@/i18n";
import { fileName, readableSize, save, toast } from "@/kit";
import { hand } from "@/lib/handoff";
import { Growing } from "@/ui/Growing";
import { Paper } from "@/ui/Paper";
import { SignPad } from "@/ui/SignPad";
import { useLocale } from "@/use-locale";
import type { Order, Source } from "./order";
import { type Made, useIssued } from "./use-issued";

const sources: { id: Source; title: string }[] = [
  { id: "idea", title: "An idea" },
  { id: "pdf", title: "A PDF" },
  { id: "paper", title: "A form on paper" },
];
const parts: { id: Ask; title: string }[] = [
  { id: "name", title: "Full name" },
  { id: "email", title: "Email address" },
  { id: "phone", title: "Phone" },
  { id: "date", title: "Date of birth" },
  { id: "choice", title: "Pick one" },
  { id: "own", title: "Your own question" },
  { id: "long", title: "A long answer" },
  { id: "consent", title: "A promise" },
  { id: "signature", title: "Signature" },
];

type Props = {
  order: Order;
  /** The page that comes of it. */
  composed: Composed;
  change: (part: Partial<Order>) => void;
  /** Opens the file picker, for a PDF or a photo of a form. */
  attach: () => void;
  onMade: (made: Made) => void;
};

export function OrderForm({ order, composed, change, attach, onMade }: Props) {
  useLocale();
  const title = order.title.trim() || t("Untitled form");
  const { made, failed, get } = useIssued(composed, order.signature, title);
  const [busy, setBusy] = useState(false);
  // The stamp belongs to the form that was saved. After a change it is another form.
  const [stamped, setStamped] = useState<Pick<Made, "composed" | "seal"> | null>(null);
  const [today, setToday] = useState("");
  const isStamped = stamped?.composed === composed && stamped.seal === order.signature;
  const { free, height } = composed;
  const fromIdea = order.source === "idea";

  useEffect(() => {
    if (made) onMade(made);
  }, [made, onMade]);

  const failure = () => toast.error(t("Could not create the fillable PDF. Check the fields and try again."));
  const download = async () => {
    setBusy(true);
    try {
      const { bytes, fields, seal } = await get();
      if (!fields) {
        toast.error(t("The form asks for nothing yet. Tick something in its second part."), { id: "nothing" });
        return;
      }
      save(new Blob([bytes as Uint8Array<ArrayBuffer>], { type: "application/pdf" }), fileName(title, "pdf", "form"));
      setToday(new Date().toLocaleDateString(document.documentElement.lang, { day: "numeric", month: "long", year: "numeric" }));
      setStamped({ composed, seal });
    } catch {
      failure();
    } finally {
      setBusy(false);
    }
  };
  const open = async () => {
    setBusy(true);
    try {
      const { base, controls } = await get();
      await hand("editor", { name: fileName(title, "pdf", "form"), bytes: base, controls }).catch(() => toast.error(t("This browser refuses to store anything. Download the form and open it in the editor.")));
    } catch {
      failure();
    } finally {
      setBusy(false);
    }
  };
  const toggle = (id: Ask) => change({ asks: order.asks.includes(id) ? order.asks.filter((one) => one !== id) : [...order.asks, id] });

  // On a phone the page is out of sight while someone fills this in. A small one stays in view.
  const result = useRef<HTMLDivElement>(null);
  const [inView, setInView] = useState(true);
  useEffect(() => {
    if (!result.current) return;
    // Everything above the window counts as seen, or a jump to the end of the page would go unnoticed.
    const watcher = new IntersectionObserver((entries) => setInView(entries[entries.length - 1].isIntersecting), { threshold: 0.12, rootMargin: "100000px 0px 0px 0px" });
    watcher.observe(result.current);
    return () => watcher.disconnect();
  }, []);
  return (
    <section className="order" aria-label={t("Fill in this form")}>
      <div className="order-form">
        <header className="order-head">
          <h1>Fill in this form to make yours.</h1>
          <p>FormForge makes PDFs that people can fill in, sign and send back. It works in your browser, and your files never leave it.</p>
        </header>

        <fieldset className="order-row">
          <legend>
            <span className="order-number" aria-hidden="true">
              1
            </span>
            What have you got?
          </legend>
          <div className="order-body order-split">
            <div className="order-ticks order-ticks-column">
              {sources.map(({ id, title: name }) => (
                <label key={id} className="tick">
                  <input type="radio" name="source" checked={order.source === id} onChange={() => change({ source: id })} />
                  <span>{name}</span>
                </label>
              ))}
            </div>
            {fromIdea ? (
              <label className="cell order-title">
                <span>What is the form called?</span>
                <Growing value={order.title} maxLength={120} set={(title) => change({ title })} />
              </label>
            ) : (
              <button type="button" className="attach" onClick={attach}>
                {order.source === "pdf" ? <FileUp size={24} strokeWidth={1.75} aria-hidden="true" /> : <ScanText size={24} strokeWidth={1.75} aria-hidden="true" />}
                <strong>{order.source === "pdf" ? t("Attach the PDF here") : t("Attach a photo or scan here")}</strong>
                <span>The editor opens it and looks for the boxes to fill in.</span>
              </button>
            )}
          </div>
        </fieldset>

        <fieldset className="order-row" disabled={!fromIdea}>
          <legend>
            <span className="order-number" aria-hidden="true">
              2
            </span>
            What should people fill in?
          </legend>
          <div className="order-body">
            <div className="order-ticks">
              {parts.map(({ id, title: name }) => (
                <label key={id} className="tick">
                  <input type="checkbox" checked={order.asks.includes(id)} onChange={() => toggle(id)} />
                  <span>{name}</span>
                </label>
              ))}
            </div>
            {order.asks.includes("choice") ? (
              <div className="order-pair">
                <label className="cell">
                  <span>The question</span>
                  <Growing value={order.question} maxLength={120} set={(question) => change({ question })} />
                </label>
                <label className="cell">
                  <span>Its answers, with commas between them</span>
                  <Growing value={order.answers} maxLength={300} set={(answers) => change({ answers })} />
                </label>
              </div>
            ) : null}
            {order.asks.includes("own") ? (
              <label className="cell">
                <span>Your own question</span>
                <Growing value={order.own} maxLength={160} set={(own) => change({ own })} />
              </label>
            ) : null}
            {fromIdea ? null : <p className="note">Not needed. The form you attach already says it.</p>}
          </div>
        </fieldset>

        <fieldset className="order-row" disabled={!fromIdea}>
          <legend>
            <span className="order-number" aria-hidden="true">
              3
            </span>
            How do they send it back?
          </legend>
          <div className="order-body order-back">
            <div className="order-ticks order-ticks-column">
              <label className="tick">
                <input type="radio" name="back" checked={order.back === "email"} onChange={() => change({ back: "email" })} />
                <span>By email</span>
              </label>
              <label className="tick">
                <input type="radio" name="back" checked={order.back === "paper"} onChange={() => change({ back: "paper" })} />
                <span>On paper</span>
              </label>
            </div>
            <label className="cell">
              <span>{order.back === "email" ? t("To which address?") : t("Where to?")}</span>
              <input value={order.address} type={order.back === "email" ? "email" : "text"} maxLength={120} autoComplete="off" onChange={(event) => change({ address: event.currentTarget.value })} />
            </label>
            <label className="cell">
              <span>By when?</span>
              <input value={order.by} type="date" onChange={(event) => change({ by: event.currentTarget.value })} />
            </label>
          </div>
        </fieldset>

        <div className="order-row order-sign">
          <h2>
            <span className="order-number order-cross" aria-hidden="true" />
            Sign here
          </h2>
          <div className="order-body">
            <SignPad value={order.signature} onChange={(signature) => change({ signature })} aspect={4.6} label={t("Your signature")} />
            <p className="note">It is printed on the form as a picture. It is not a digital certificate.</p>
          </div>
        </div>
      </div>

      <div ref={result} className="order-result">
        <div className="order-paper" data-stamped={isStamped}>
          <Paper composed={composed} measure={browserPen.measure} seal={order.signature} label={t("The form you are making: {name}", { name: title })} />
          {isStamped ? (
            <p className="stamp" data-user-content="" style={{ top: `${((free.y + free.h / 2) * 100) / height}%` }}>
              <strong>{t("Issued")}</strong>
              <span>{today}</span>
            </p>
          ) : null}
        </div>
        <dl className="office" aria-label={t("For office use")}>
          <div>
            <dt>Fields</dt>
            <dd className="typed" data-testid="made-fields">
              {made ? made.fields : "…"}
            </dd>
          </div>
          <div>
            <dt>Pages</dt>
            <dd className="typed">1</dd>
          </div>
          <div>
            <dt>Size</dt>
            <dd className="typed" data-user-content="">
              {made ? readableSize(made.bytes.length) : "…"}
            </dd>
          </div>
        </dl>
        {failed ? (
          <p className="order-failed" role="alert">
            Could not create the fillable PDF. Check the fields and try again.
          </p>
        ) : null}
        <div className="order-actions">
          <button type="button" className="btn btn-main" onClick={() => void download()} disabled={busy}>
            <Download size={18} aria-hidden="true" />
            Download the form you just made
          </button>
          <button type="button" className="btn" onClick={() => void open()} disabled={busy}>
            <PencilRuler size={18} aria-hidden="true" />
            Open it in the editor
          </button>
        </div>
      </div>

      <div className="order-dock" hidden={inView}>
        <button type="button" aria-label={t("See the whole page")} onClick={() => result.current?.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" })}>
          <Paper composed={composed} measure={browserPen.measure} seal={order.signature} label="" />
        </button>
        <button type="button" className="btn btn-main" onClick={() => void download()} disabled={busy}>
          <Download size={18} aria-hidden="true" />
          Download the form
        </button>
      </div>
    </section>
  );
}
