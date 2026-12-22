import { Keys } from "@/kit";
import { pageMetadata } from "@/site/info";
import { Kinds } from "@/site/Kinds";
import "@/site/text.css";

export const metadata = pageMetadata("/guide/", "How it works · FormForge", "How a PDF becomes a form that people can fill in, sign and send back, step by step, with every kind of field and all the keys.");

const keys: { does: string; keys: string[] }[] = [
  { does: "Go to the name of the chosen field, and back", keys: ["enter"] },
  { does: "Move the chosen field by one point, or by ten", keys: ["arrowright", "shift+arrowright"] },
  { does: "Make it larger or smaller", keys: ["alt+arrowright", "alt+shift+arrowright"] },
  { does: "Undo, and do it again", keys: ["mod+z", "mod+shift+z"] },
  { does: "Make a copy beside it", keys: ["mod+d"] },
  { does: "Remove it", keys: ["delete"] },
  { does: "Let go of a tool or a field", keys: ["escape"] },
  { does: "Open a file", keys: ["mod+o"] },
  { does: "Download the fillable PDF", keys: ["mod+s"] },
];

export default function Page() {
  return (
    <article className="text">
      <h1>How it works</h1>
      <p className="text-lead">A form is made, tried, sent out and read again. These are the notes for each step, in the order you will need them.</p>
      <ol className="text-form">
        <li className="text-row">
          <span className="text-number" aria-hidden="true">
            1
          </span>
          <div className="text-body">
            <h2>Start with what you have</h2>
            <p>Open a PDF in the editor, or a photo or scan of a form on paper. Photos are put straight first. With only an idea in hand, tick what you want to ask on the home page and the form is written for you.</p>
            <p>Files can have up to 300 pages and 40 MB. A PDF that is locked or already signed has to be saved as an ordinary, unsigned copy first.</p>
          </div>
        </li>
        <li className="text-row">
          <span className="text-number" aria-hidden="true">
            2
          </span>
          <div className="text-body">
            <h2>Let it find the boxes</h2>
            <p>The finder measures lines, boxes, circles and table cells, and reads the words beside them. What it finds is drawn on the page in pencil. Take all of it at once, or click only the places you want.</p>
            <p>A page that is only a picture has no words that can be read. The fields on it are numbered, and you give them their names.</p>
          </div>
        </li>
        <li className="text-row">
          <span className="text-number" aria-hidden="true">
            3
          </span>
          <div className="text-body">
            <h2>Set up the fields</h2>
            <p>Give every field a name, because it becomes the heading of a column when the answers come back. On a page without any words the name is printed beside the field as well.</p>
            <p>Mark what is required, limit how much fits, and drag the fields in the list into the order in which the Tab key should visit them.</p>
          </div>
        </li>
        <li className="text-row">
          <span className="text-number" aria-hidden="true">
            4
          </span>
          <div className="text-body">
            <h2>Fill it in yourself</h2>
            <p>Switch from Build to Fill in. You see the finished PDF as the people who get it will, and you can type, tick and sign. Whatever annoys you there will annoy everybody else.</p>
          </div>
        </li>
        <li className="text-row">
          <span className="text-number" aria-hidden="true">
            5
          </span>
          <div className="text-body">
            <h2>Send it, and collect what comes back</h2>
            <p>Download the PDF and send it any way you like. People fill it in with their own PDF reader, or on the Fill in page. When the copies return, drop the whole pile on Collect: every file becomes a row, every field a column, and what is missing is marked.</p>
            <a className="btn btn-main" href="/editor/">
              Open the editor
            </a>
          </div>
        </li>
      </ol>

      <section className="text-more">
        <h2>Everything you can put on a page</h2>
        <p>Try them. Besides these you can print text on the page, which is not a field but tells people what to do.</p>
        <Kinds />
      </section>

      <section className="text-more">
        <h2>Keys in the editor</h2>
        <table className="key-table">
          <tbody>
            {keys.map((row) => (
              <tr key={row.does}>
                <td>
                  {row.keys.map((one) => (
                    <Keys key={one} combination={one} />
                  ))}
                </td>
                <th scope="row">{row.does}</th>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </article>
  );
}
