import { CollectPage } from "@/collect/CollectPage";
import { pageMetadata } from "@/site/info";

export const metadata = pageMetadata("/collect/", "Collect PDF forms in a table · FormForge", "Drop many filled PDF forms and get one table, with missing answers marked. Save it as CSV. Nothing is uploaded.");
export default function Page() {
  return <CollectPage />;
}
