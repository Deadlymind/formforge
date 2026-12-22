import { Plus } from "lucide-react";
import { pageMetadata } from "@/site/info";
import "@/site/text.css";

export const metadata = pageMetadata("/faq/", "FAQ · FormForge", "Answers about files and privacy, signatures, forms from other programs, and what the finder can and cannot see.");

const questions: { ask: string; say: string[] }[] = [
  {
    ask: "Where are my files processed?",
    say: ["On your own device, in this tab. There is no server that could receive them. Once the pages have been loaded, they work without a connection too."],
  },
  {
    ask: "Which programs can open the forms?",
    say: [
      "The fields are the ordinary form fields of the PDF standard. Acrobat Reader and the PDF viewers of Chrome, Edge and Firefox can fill them in.",
      "Mail programs and phones often show only a picture of an attachment. Ask people to open the file in a PDF reader, or on the Fill in page here.",
    ],
  },
  {
    ask: "Can I edit existing fields?",
    say: ["Yes. A form that was made here opens with its fields ready to change. For a form from another program the editor asks first, because fields that run a script or belong to a larger group stay as they are."],
  },
  {
    ask: "The finder missed a box. What now?",
    say: ["Choose a kind of field on the left and draw it with the mouse, or press Enter on the kind to have it put in a free place. The finder looks for printed lines, boxes and circles, so an empty space without any of them is something only you can see."],
  },
  {
    ask: "Is a signature made here legally valid?",
    say: ["It is a picture of a signature on the page, like one that was printed, signed and scanned. It is not a digital certificate. Whether a picture is enough depends on the document and the country, so ask whoever wants the form."],
  },
  {
    ask: "Can Collect read photos of filled forms?",
    say: ["No. It reads what was typed and ticked in the fields of a PDF. A photo or a printout holds no such answers, only ink, and guessing at handwriting would put mistakes into your table."],
  },
  {
    ask: "How do I keep my work?",
    say: ["The form you are working on is kept in this browser and is there when you come back. Clearing the site data removes it, so download the PDF when it is finished. You can open it here again and go on."],
  },
  {
    ask: "What does it cost?",
    say: ["Nothing. There is no account, and nothing is added to your forms."],
  },
];

export default function Page() {
  return (
    <article className="text">
      <h1>Questions and answers</h1>
      <div className="text-form">
        {questions.map(({ ask, say }, at) => (
          <details key={ask} className="ask" open={at === 0}>
            <summary>
              <Plus size={24} aria-hidden="true" />
              <span>{ask}</span>
            </summary>
            <div>
              {say.map((one) => (
                <p key={one}>{one}</p>
              ))}
            </div>
          </details>
        ))}
      </div>
    </article>
  );
}
