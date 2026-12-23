import { DesignNote } from "@/design/DesignSwitch";
import { pageMetadata, site } from "@/site/info";
import { Kept } from "@/site/Kept";
import "@/site/text.css";

export const metadata = pageMetadata("/privacy/", "Privacy · FormForge", "FormForge works on your device. What it keeps in this browser, how to clear it, and what it never does.");

const Ticked = () => (
  <span className="text-number" aria-hidden="true">
    <span className="page-box" />
  </span>
);

export default function Page() {
  return (
    <article className="text">
      <h1>Privacy</h1>
      <p className="text-lead">Other forms ask you to declare things. This one declares things to you.</p>
      <ul className="text-form">
        <li className="text-row">
          <Ticked />
          <div className="text-body">
            <h2>Your files stay on your device</h2>
            <p>PDFs, photos, answers and signatures are read and written by this page, in this browser. None of them is uploaded, because there is no server behind this site that could take them. There is no account, no advertising and no tracking.</p>
          </div>
        </li>
        <li className="text-row">
          <Ticked />
          <div className="text-body">
            <h2>Unfinished work is kept in this browser</h2>
            <p>So that a closed tab loses nothing, the form you are working on is stored here, with its file and your answers, until you clear it. On a computer that you share with others, clear it before you leave. Your language and theme are remembered as well.</p>
            <DesignNote />
            <Kept />
          </div>
        </li>
        <li className="text-row">
          <Ticked />
          <div className="text-body">
            <h2>A form carries what you put into it</h2>
            <p>A PDF holds its title, the names of its fields and every answer, in a form that computers can read. Look through a filled copy before you pass it on.</p>
          </div>
        </li>
        <li className="text-row">
          <Ticked />
          <div className="text-body">
            <h2>You can check all of this</h2>
            <p>The source of this site is public. Or open the editor, switch your connection off, and make a form without it.</p>
            <a className="btn" href={site.source} target="_blank" rel="noreferrer">
              Read the source
            </a>
          </div>
        </li>
      </ul>
    </article>
  );
}
