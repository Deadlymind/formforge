import { LostNumber } from "@/site/Lost";
import "@/site/text.css";

export const metadata = {
  title: { absolute: "Page not found · FormForge" },
  robots: { index: false },
};
export default function NotFound() {
  return (
    <section className="lost">
      <h1>Page not found</h1>
      <p>No form was ever issued under this number, or it has been withdrawn since.</p>
      <LostNumber />
      <div className="lost-ways">
        <a className="btn btn-main" href="/">
          Go to the home page
        </a>
        <a className="btn" href="/editor/">
          Open the editor
        </a>
      </div>
    </section>
  );
}
