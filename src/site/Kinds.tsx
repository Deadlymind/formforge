"use client";
// One of each kind of field, to try out before choosing.
import { useState } from "react";
import type { Signature } from "@/engine/fill";
import { t } from "@/i18n";
import { SignPad } from "@/ui/SignPad";
import { useLocale } from "@/use-locale";

export function Kinds() {
  useLocale();
  const [signature, setSignature] = useState<Signature | undefined>();
  return (
    <ul className="kinds">
      <li>
        <h3>Text</h3>
        <p>One line: a name, a number, an address.</p>
        <label className="cell">
          <span>Name of the marrow</span>
          <input defaultValue={t("Big Bertha")} key={t("Big Bertha")} maxLength={60} />
        </label>
      </li>
      <li>
        <h3>Paragraph</h3>
        <p>Several lines that wrap inside the box.</p>
        <label className="cell">
          <span>How was it grown?</span>
          <textarea rows={2} defaultValue={t("With patience, and a radio playing near it at night.")} key={t("With patience, and a radio playing near it at night.")} />
        </label>
      </li>
      <li>
        <h3>Checkbox</h3>
        <p>Each one is ticked or not, on its own.</p>
        <div className="kind-ticks">
          <label className="tick">
            <input type="checkbox" defaultChecked />
            <span>It has a name</span>
          </label>
          <label className="tick">
            <input type="checkbox" />
            <span>It answers to it</span>
          </label>
        </div>
      </li>
      <li>
        <h3>Pick one</h3>
        <p>Several round buttons, and only one can be chosen.</p>
        <div className="kind-ticks">
          <label className="tick">
            <input type="radio" name="kind-size" defaultChecked />
            <span>Big</span>
          </label>
          <label className="tick">
            <input type="radio" name="kind-size" />
            <span>Very big</span>
          </label>
          <label className="tick">
            <input type="radio" name="kind-size" />
            <span>Needs a crane</span>
          </label>
        </div>
      </li>
      <li>
        <h3>Dropdown</h3>
        <p>A list that opens, for choices that would take up too much room.</p>
        <label className="cell">
          <span>Tent</span>
          <select defaultValue="b">
            <option value="a">Pumpkins and marrows</option>
            <option value="b">Leeks, measured lying down</option>
            <option value="c">Anything that needs explaining</option>
          </select>
        </label>
      </li>
      <li>
        <h3>One box for each character</h3>
        <p>For numbers of a known length, such as a postcode. It is a text field with a character limit.</p>
        <div className="kind-comb" role="group" aria-label={t("Entry number")}>
          {["0", "4", "1", ""].map((digit, at) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: four boxes that never move
            <input key={at} defaultValue={digit} maxLength={1} inputMode="numeric" aria-label={t("Character {number}", { number: at + 1 })} />
          ))}
        </div>
      </li>
      <li>
        <h3>Signature</h3>
        <p>Whoever fills in the form here can draw it or type a name. In other PDF readers it is an ordinary signature field.</p>
        <SignPad value={signature} onChange={setSignature} aspect={5.6} label={t("Your signature")} />
      </li>
    </ul>
  );
}
