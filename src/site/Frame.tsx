"use client";
// What stands around every page: the first row of the form with its pages, and the last row.
import { LockKeyhole, Menu, Moon, Sun } from "lucide-react";
import { usePathname } from "next/navigation";
import { ThemeProvider, useTheme } from "next-themes";
import { useEffect, useRef } from "react";
import { LanguageMenu } from "@/app/language";
import { Kit, LoadoutButton } from "@/kit";
import { pages, site } from "./info";

const kitPages = [{ href: "/", title: "Home" }, ...pages, { href: "/privacy/", title: "Privacy" }];
/** Pages that fill the window. */
const tools = new Set(["/editor/", "/fill/", "/collect/"]);

function PageLinks({ route }: { route: string }) {
  return pages.map(({ href, title }) => (
    <a key={href} href={href} aria-current={route === href ? "page" : undefined}>
      <span className="page-box" aria-hidden="true" />
      {title}
    </a>
  ));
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
      <header className="top">
        <a href="/" className="brand" translate="no">
          <img src="/icon.svg" alt="" width={30} height={30} />
          {site.name}
        </a>
        <nav className="tabs" aria-label="Pages">
          <PageLinks route={route} />
        </nav>
        <button type="button" className="menu-button" popoverTarget="page-menu">
          <Menu size={20} aria-hidden="true" />
          Menu
        </button>
        <div className="top-tools">
          <LanguageMenu />
          <ThemeButton />
          <LoadoutButton />
        </div>
      </header>
      <div ref={menu} id="page-menu" popover="auto" className="menu">
        <nav aria-label="Menu">
          <PageLinks route={route} />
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
