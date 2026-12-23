"use client";
// What stands around every page: the first row of the form with its pages, and the last row.
import { LockKeyhole, Menu, Moon, Sun } from "lucide-react";
import { usePathname } from "next/navigation";
import { ThemeProvider, useTheme } from "next-themes";
import { type RefObject, useEffect, useRef, useState } from "react";
import { LanguageMenu } from "@/app/language";
import { DesignSwitch } from "@/design/DesignSwitch";
import { Kit, LoadoutButton } from "@/kit";
import { pages, site } from "./info";

const kitPages = [{ href: "/", title: "Home" }, ...pages, { href: "/privacy/", title: "Privacy" }];
/** Pages that fill the window. */
const tools = new Set(["/editor/", "/fill/", "/collect/"]);

function PageLinks({ route }: { route: string }) {
  return pages.map(({ href, title }) => (
    <a key={href} href={href} aria-current={route === href ? "page" : undefined}>
      <span className="page-box" aria-hidden="true" />
      <span>{title}</span>
    </a>
  ));
}

/** Whether the names of the pages are too long for one row of the header. The menu has them then. */
function useTight(nav: RefObject<HTMLElement | null>): boolean {
  const [tight, setTight] = useState(false);
  useEffect(() => {
    const names = nav.current;
    if (!names) return;
    const watcher = new ResizeObserver(() => {
      // Short names may take two lines. More of them would make the row higher.
      const high = Array.from(names.querySelectorAll("a > span:last-child"), (name) => name.getBoundingClientRect().height);
      setTight(names.scrollWidth > names.clientWidth + 1 || Math.max(...high) > 42);
    });
    watcher.observe(names);
    // They get longer or shorter in another language.
    for (const link of names.children) watcher.observe(link);
    return () => watcher.disconnect();
  }, [nav]);
  return tight;
}

function ThemeButton() {
  const { resolvedTheme, setTheme } = useTheme();
  return (
    <button type="button" className="icon-btn theme-button" aria-label="Toggle theme" title="Toggle theme" onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}>
      <Sun size={19} aria-hidden="true" />
      <Moon size={19} aria-hidden="true" />
    </button>
  );
}

function Contents({ children }: { children: React.ReactNode }) {
  const route = usePathname().replace(/\/?$/, "/");
  const menu = useRef<HTMLDivElement>(null);
  const names = useRef<HTMLElement>(null);
  const tight = useTight(names);
  // A link in the menu leads to another page. The menu does not come along.
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when the page changes
  useEffect(() => {
    if (menu.current?.matches(":popover-open")) menu.current.hidePopover();
  }, [route]);
  return (
    <div className={tools.has(route) ? "frame-tool" : undefined}>
      <a href="#content" className="skip">
        Skip to content
      </a>
      <header className="top" data-tight={tight || undefined}>
        <a href="/" className="brand" translate="no">
          <img src="/kit/icons/formforge.svg" alt="" width={30} height={30} />
          <span>{site.name}</span>
        </a>
        <nav ref={names} className="tabs" aria-label="Pages">
          <PageLinks route={route} />
        </nav>
        <div className="top-tools">
          <DesignSwitch here="new" />
          <LanguageMenu />
          <ThemeButton />
          <button type="button" className="menu-button" popoverTarget="page-menu">
            <Menu size={20} aria-hidden="true" />
            <span>Menu</span>
          </button>
          <LoadoutButton />
        </div>
      </header>
      <div ref={menu} id="page-menu" popover="auto" className="menu">
        <nav aria-label="Menu">
          <PageLinks route={route} />
          <DesignSwitch here="new" row />
        </nav>
      </div>
      <main id="content" tabIndex={-1}>
        {children}
      </main>
      <footer className="foot">
        <p>
          <LockKeyhole size={16} aria-hidden="true" />
          Files stay on your device
        </p>
        <a href="/privacy/">Privacy</a>
        <a href="/faq/">FAQ</a>
        <a href={site.source} target="_blank" rel="noreferrer">
          View source
        </a>
        <a href="https://deadlymind.com/en/loadout" target="_blank" rel="noreferrer" translate="no">
          Loadout
        </a>
      </footer>
    </div>
  );
}

export function Frame({ children }: { children: React.ReactNode }) {
  return (
    <ThemeProvider attribute="class" defaultTheme="system" disableTransitionOnChange>
      <Contents>{children}</Contents>
      <Kit app="formforge" pages={kitPages} />
    </ThemeProvider>
  );
}
