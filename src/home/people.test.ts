import { describe, expect, it } from "vitest";
import { asks, compose } from "../engine/compose";
import { issue } from "../engine/issue";
import { collect } from "../engine/table";
import { measureText } from "../engine/text";
import { fillCopies } from "../lib/copies";
import { readReplies } from "../lib/replies";
import { planWords, tableWords } from "../lib/words";
import { firstOrder, planOf } from "./order";
import { answers, saidBy } from "./people";

describe("the pile on the home page", () => {
  it("shows beforehand exactly what is read out of the real copies later", async () => {
    const plan = { ...planOf(firstOrder()), asks };
    const composed = compose(plan, planWords(plan), measureText);
    const crowd = answers(Date.UTC(2026, 5, 12));
    const { bytes } = await issue(composed, undefined, { title: plan.title });
    const { replies, troubles } = await readReplies(await fillCopies({ bytes, composed }, crowd), [], () => undefined);
    expect(troubles).toEqual([]);
    const real = collect(replies, tableWords());
    const before = collect(crowd.map((person, at) => ({ id: at + 1, file: person.file, fields: saidBy(composed, person) })), tableWords());
    expect(before).toEqual(real);
    // Everybody but Ida forgets something.
    expect(real.rows.map((row) => row.missing > 0)).toEqual([false, true, true, true, true, true]);
  });
});
