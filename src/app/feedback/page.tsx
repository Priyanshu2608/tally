import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { readFeedback } from "@/lib/feedback";

export const metadata: Metadata = { title: "Tally feedback", robots: { index: false, follow: false } };

const LABEL: Record<string, string> = { problem: "Problem", idea: "Idea", other: "Other" };

/** The owner's view of beta feedback. Open it as /feedback?key=… with the FEEDBACK_KEY set on the server. */
export default async function FeedbackPage({ searchParams }: { searchParams: Promise<{ key?: string; kind?: string }> }) {
  const { key = "", kind } = await searchParams;
  const all = await readFeedback(key);
  if (!all) notFound();
  const rows = kind ? all.filter((r) => r.kind === kind) : all;
  const testers = new Set(all.map((r) => r.name)).size;
  const count = (k: string) => all.filter((r) => r.kind === k).length;
  const link = (k?: string) => `/feedback?key=${encodeURIComponent(key)}${k ? `&kind=${k}` : ""}`;
  return (
    <main className="feedback-admin">
      <h1>Feedback</h1>
      <p className="lede">{all.length} {all.length === 1 ? "note" : "notes"} from {testers} {testers === 1 ? "tester" : "testers"}. Newest first, times in India.</p>
      <nav className="segment" aria-label="Filter">
        <a href={link()} aria-current={!kind ? "page" : undefined}>All {all.length}</a>
        {Object.entries(LABEL).map(([k, l]) => <a key={k} href={link(k)} aria-current={kind === k ? "page" : undefined}>{l} {count(k)}</a>)}
      </nav>
      {rows.length ? (
        <ol>
          {rows.map((r) => (
            <li key={r.id}>
              <header><b>{r.name}</b><span className={`kind ${r.kind}`}>{LABEL[r.kind] ?? r.kind}</span><time>{r.at}</time></header>
              <p>{r.message}</p>
              <small>Tally {r.version || "?"}{r.device ? ` · ${r.device}` : ""}</small>
            </li>
          ))}
        </ol>
      ) : <p className="lede">Nothing here yet.</p>}
    </main>
  );
}
