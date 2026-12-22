/**
 * For the `ref` of a part that scrolls sideways. It says where there is more to
 * see: with data-before where something has been scrolled away, and with
 * data-after where something is still to come.
 */
export function edges(element: HTMLElement | null) {
  if (!element) return;
  const look = () => {
    // From right to left the position counts down from zero.
    const gone = Math.abs(element.scrollLeft);
    element.toggleAttribute("data-before", gone > 1);
    element.toggleAttribute("data-after", element.scrollWidth - element.clientWidth - gone > 1);
  };
  const observer = new ResizeObserver(look);
  observer.observe(element);
  if (element.firstElementChild) observer.observe(element.firstElementChild);
  element.addEventListener("scroll", look, { passive: true });
  return () => {
    observer.disconnect();
    element.removeEventListener("scroll", look);
  };
}
