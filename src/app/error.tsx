"use client";
export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <section className="panel" role="alert">
      <h2>Unable to load this view</h2>
      <p>Check your connection and try again.</p>
      <button onClick={reset}>Try again</button>
    </section>
  );
}
