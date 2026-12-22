"use client";
import "@/site/text.css";

export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <section className="lost" role="alert">
      <h1>Something went wrong on this page.</h1>
      <p>Your saved work is still in this browser. Try again, and if it happens twice, reload the page or open a smaller file.</p>
      <div className="lost-ways">
        <button type="button" className="btn btn-main" onClick={reset}>
          Try again
        </button>
        <a className="btn" href="/">
          Go to the home page
        </a>
      </div>
    </section>
  );
}
