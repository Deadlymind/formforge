"use client";
import { X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { Signature } from "@/engine/fill";
import { t } from "@/i18n";
import { SignPad } from "@/ui/SignPad";
import { useLocale } from "@/use-locale";

type Props = { title: string; aspect: number; value: Signature | undefined; onSign: (signature: Signature | undefined) => void; onClose: () => void };
export function SignDialog({ title, aspect, value, onSign, onClose }: Props) {
  useLocale();
  const dialog = useRef<HTMLDialogElement>(null);
  const [signature, setSignature] = useState(value);
  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal();
  }, []);
  return (
    <dialog ref={dialog} className="sign-dialog" aria-labelledby="sign-title" onClose={onClose}>
      <header>
        <h2 id="sign-title" data-user-content="">
          {title}
        </h2>
        <button type="button" className="icon-btn" aria-label={t("Close")} onClick={() => dialog.current?.close()}>
          <X size={20} aria-hidden="true" />
        </button>
      </header>
      <SignPad value={signature} onChange={setSignature} aspect={Math.max(2.4, Math.min(4.2, aspect))} label={t("Your signature")} />
      <footer>
        <button
          type="button"
          className="btn btn-main"
          disabled={!signature}
          onClick={() => {
            onSign(signature);
            dialog.current?.close();
          }}
        >
          Put it on the form
        </button>
        {value ? (
          <button
            type="button"
            className="btn"
            onClick={() => {
              onSign(undefined);
              dialog.current?.close();
            }}
          >
            Take the signature off
          </button>
        ) : null}
        <p className="note">This puts a picture of your signature on the page, as if you had signed on paper. It is not a digital certificate, and it does not prove who signed.</p>
      </footer>
    </dialog>
  );
}
