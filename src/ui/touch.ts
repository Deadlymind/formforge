// Where a finger draws a line or pulls at something, nothing scrolls. Chrome still
// reckons that the page rolls on after a quick movement, and swallows the next
// tap, because it seems to stop the rolling. Unless the app takes the movement.

/** Takes the movements of fingers on an element, as long as `when` says so. Gives back how to end that. */
export function ownTouch(element: HTMLElement | SVGElement, when: () => boolean = () => true): () => void {
  const take = (event: Event) => {
    if (event.cancelable && when()) event.preventDefault();
  };
  element.addEventListener("touchmove", take, { passive: false });
  return () => element.removeEventListener("touchmove", take);
}
