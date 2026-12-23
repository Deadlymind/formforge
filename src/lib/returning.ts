// Whoever comes back would see the words for newcomers until their own work has
// been read, and then the page would jump. So a tool that holds some work notes
// that down where the next visit can read it at once. work.css does the rest.
import type { Work } from "./handoff";

type Tool = keyof Work;
const place = "formforge.returning";

/** Runs in the layout, in front of everything that is painted. */
export const hideWelcome = `try{if((localStorage.getItem("${place}")||"").split(" ").includes(location.pathname.split("/")[1]))document.documentElement.dataset.returning=""}catch(e){}`;

/** Whether a tool has something of the visitor's own to show. */
export function noteWork(tool: Tool, has: boolean): void {
  try {
    const before = (localStorage.getItem(place) ?? "").split(" ").filter((one) => one && one !== tool);
    const now = has ? [...before, tool] : before;
    if (now.length) localStorage.setItem(place, now.join(" "));
    else localStorage.removeItem(place);
  } catch {
    // Then the words for newcomers show for a moment.
  }
}
/** From here on the page itself knows what to show. */
export const welcomeAgain = (): void => {
  delete document.documentElement.dataset.returning;
};
