"use client";

import { useState } from "react";
import type { Email, Outcome } from "@/lib/types";

type Result =
  | { ok: false; errors: string[]; emails: Email[] }
  | { ok: true; outcomes: Outcome[]; emails: Email[]; summaryText: string };

export default function Home() {
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<Result | null>(null);
  const [replies, setReplies] = useState<Record<string, string>>({});

  async function run(withReplies = false) {
    if (!file) return;
    setBusy(true);
    const fd = new FormData();
    fd.append("file", file);
    if (withReplies) {
      const list = Object.entries(replies).flatMap(([inviteId, text]) =>
        text
          .split(/\n-{3,}\n/)
          .map((t, i) => ({ inviteId, round: i + 1, text: t.trim() }))
          .filter((r) => r.text)
      );
      fd.append("replies", JSON.stringify(list));
    }
    try {
      const r = await fetch("/api/run", { method: "POST", body: fd });
      setRes(await r.json());
    } catch {
      setRes({ ok: false, errors: ["The server could not be reached. Try again."], emails: [] });
    }
    setBusy(false);
  }

  return (
    <main>
      <h1>Glowleaf Creator Outreach</h1>
      <p className="sub">
        Upload the campaign roster. Each creator is offered their standard fee, negotiated within the approved maximum, chased once,
        and accounted for in one summary. Requests outside the brief are escalated to the brand manager.
      </p>

      <div className="card">
        <div className="row">
          <input type="file" accept=".xlsx,.xls" onChange={(e) => { setFile(e.target.files?.[0] ?? null); setRes(null); }} />
          <button disabled={!file || busy} onClick={() => run(false)}>{busy ? "Running…" : "Run outreach"}</button>
          <a href="/sample-roster.xlsx" download>Download sample roster</a>
        </div>
        <p className="meta" style={{ marginTop: 10 }}>
          Sheets: <b>Creators</b> (ID, Name, Email, Niche, Standard Fee, Max Fee), <b>Invitations</b> (Invite ID, Creator ID, Campaign,
          Product, Deliverables, Posting Deadline, Manager Email), optional <b>Replies</b> (Invite ID, Round, Reply) to simulate creator
          replies. Emails are simulated: shown here, not sent.
        </p>
      </div>

      {res && !res.ok && (
        <div className="card err" style={{ marginTop: 20 }}>
          <b>File rejected. Nothing was sent to creators.</b>
          <ul>{res.errors.map((e, i) => <li key={i}>{e}</li>)}</ul>
          {res.emails.length > 0 && <p className="meta">The brand manager was emailed this list.</p>}
        </div>
      )}

      {res && res.ok && (
        <>
          <h2>Creator outreach summary</h2>
          <pre>{res.summaryText}</pre>

          <h2>Invitations</h2>
          <div className="card">
            <table>
              <thead><tr><th>Invite</th><th>Creator</th><th>Status</th><th>Why</th><th>Simulate replies (separate rounds with ---)</th></tr></thead>
              <tbody>
                {res.outcomes.map((o) => (
                  <tr key={o.inviteId}>
                    <td>{o.inviteId}</td>
                    <td>{o.creatorName}<div className="meta">{o.creatorId}</div></td>
                    <td><span className={`pill ${o.status}`}>{o.status}</span>{o.fee ? <div>₹{o.fee.toLocaleString("en-IN")}</div> : null}</td>
                    <td className="meta">{o.reason}</td>
                    <td><textarea placeholder="e.g. I'd need 15000 for this" value={replies[o.inviteId] ?? ""} onChange={(e) => setReplies({ ...replies, [o.inviteId]: e.target.value })} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="row" style={{ marginTop: 12 }}>
              <button className="ghost" disabled={busy} onClick={() => run(true)}>Re-run with these replies</button>
            </div>
          </div>
        </>
      )}

      {res && res.emails.length > 0 && (
        <>
          <h2>Outbox ({res.emails.length} emails)</h2>
          <div className="card">
            {res.emails.map((e, i) => (
              <div className="email" key={i}>
                <b>{e.subject}</b> <span className="meta">to {e.to} · {e.kind}</span>
                <pre style={{ marginTop: 6 }}>{e.body}</pre>
              </div>
            ))}
          </div>
        </>
      )}
    </main>
  );
}
