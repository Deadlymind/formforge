import { pageMetadata } from "@/site/info";
import Tool from "../../tool";
import "../globals.css";

export const metadata = pageMetadata("/editor/", "Editor · FormForge");
export default function Page() {
  return <Tool />;
}
