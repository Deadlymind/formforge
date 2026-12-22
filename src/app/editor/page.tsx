import { Editor } from "@/editor/Editor";
import { pageMetadata } from "@/site/info";

export const metadata = pageMetadata("/editor/", "Editor · FormForge", "Turn a PDF, a scan or a photo into a form that can be filled in. The boxes on the page are found for you, and every field can be moved, named and set up.");
export default function Page() {
  return <Editor />;
}
