import { FillPage } from "@/fill/FillPage";
import { pageMetadata } from "@/site/info";

export const metadata = pageMetadata("/fill/", "Fill in a PDF form · FormForge", "Open a PDF form, type into its boxes, sign it and save a copy. Everything happens in your browser.");
export default function Page() {
  return <FillPage />;
}
