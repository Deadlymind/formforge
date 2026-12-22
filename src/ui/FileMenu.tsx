"use client";
// The cell with the name of the file, and what can be done with it.
import { ChevronDown, type LucideIcon } from "lucide-react";
import { useEffect, useId, useRef } from "react";
import { rtl } from "@/i18n";

export type FileAction = { icon: LucideIcon; title: string; run: () => void; disabled?: boolean };
/** `title` says what the menu is about to people who cannot see it. */
export function FileMenu({ name, title, actions }: { name: string; title: string; actions: readonly FileAction[] }) {
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const place = () => {
    const box = button.current?.getBoundingClientRect();
    const sheet = menu.current;
    if (!box || !sheet) return;
    const left = rtl() ? box.right - sheet.offsetWidth : box.left;
    sheet.style.top = `${box.bottom}px`;
    sheet.style.left = `${Math.max(0, Math.min(left, window.innerWidth - sheet.offsetWidth))}px`;
  };
  // In a window of another width it would hang in the wrong place.
  useEffect(() => {
    let wide = window.innerWidth;
    const close = () => {
      if (window.innerWidth !== wide && menu.current?.matches(":popover-open")) menu.current.hidePopover();
      wide = window.innerWidth;
    };
    window.addEventListener("resize", close);
    return () => window.removeEventListener("resize", close);
  }, []);
  return (
    <div className="file-cell" style={{ "--letters": name.length } as React.CSSProperties}>
      <button ref={button} type="button" popoverTarget={id} className="file-button">
        <span dir="auto" data-user-content="">
          {name}
        </span>
        <span className="unseen">{title}</span>
        <ChevronDown size={18} aria-hidden="true" />
      </button>
      <div ref={menu} id={id} popover="auto" className="file-menu" data-user-content="" onToggle={(event) => (event.newState === "open" ? place() : undefined)}>
        {actions.map(({ icon: Icon, title: action, run, disabled }) => (
          <button
            key={action}
            type="button"
            disabled={disabled}
            onClick={() => {
              menu.current?.hidePopover();
              run();
            }}
          >
            <Icon size={18} strokeWidth={1.75} aria-hidden="true" />
            {action}
          </button>
        ))}
      </div>
    </div>
  );
}
