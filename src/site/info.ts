/** What this site is called and where it lives. */
export const site = {
  name: "FormForge",
  url: "https://formforge.deadlymind.com",
  source: "https://github.com/Deadlymind/formforge",
  description: "Make a PDF people can fill in: start from an idea, a PDF or a scan. FormForge finds the boxes, turns them into fields and collects the answers in one table. Nothing is uploaded.",
} as const;

/** The pages in the header, in the order in which a form travels. */
export const pages = [
  { href: "/editor/", title: "Editor" },
  { href: "/fill/", title: "Fill in" },
  { href: "/collect/", title: "Collect" },
  { href: "/guide/", title: "How it works" },
  { href: "/faq/", title: "FAQ" },
] as const;

export function pageMetadata(path: string, title: string, description: string = site.description) {
  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: { title, description, url: path, siteName: site.name, type: "website" as const, images: [{ url: "/social/en.png", width: 1200, height: 630 }] },
  };
}
