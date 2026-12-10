"use client";

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="empty full">
      <h1>Tally couldn’t open</h1>
      <p>Your data hasn’t been changed.</p>
      <button className="primary" onClick={reset}>Try again</button>
    </main>
  );
}
