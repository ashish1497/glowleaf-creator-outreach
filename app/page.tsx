"use client";

import { useState } from "react";
import type { Email, Outcome, Status } from "@/lib/types";

type Result =
  | { ok: false; system?: boolean; errors: string[]; emails: Email[]; fixes: string[]; ignored: string[] }
  | { ok: true; outcomes: Outcome[]; emails: Email[]; summaryText: string; fixes: string[]; ignored: string[] };

const inr = (n: number) => `₹${n.toLocaleString("en-IN")}`;
const MAX_BYTES = 4 * 1024 * 1024;
const STATUSES: Status[] = ["CONFIRMED", "ESCALATED", "DECLINED", "NO_RESPONSE"];
const LABEL: Record<Status, string> = { CONFIRMED: "confirmed", ESCALATED: "for your call", DECLINED: "declined", NO_RESPONSE: "no response" };
const KIND: Record<string, string> = {
  invite: "Offer", reminder: "Reminder", clarify: "Clarify", counter_max: "Counter", confirm: "Confirm",
  polite_no: "Polite no", holding: "Holding", escalation: "Escalation", summary: "Summary", rejection: "Rejected",
};

export default function Home() {
  const [file, setFile] = useState<File | null>(null);
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<Result | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [replies, setReplies] = useState<Record<string, string>>({});
  const [hide, setHide] = useState<Record<string, boolean>>({});
  const [box, setBox] = useState<"all" | "creators" | "manager">("all");
  const [copied, setCopied] = useState(false);

  const pick = (f: File | null | undefined) => { if (f) { setFile(f); setRes(null); setReplies({}); setHide({}); setOpen(null); } };

  async function run(withReplies = false) {
    if (!file) return;
    const sys = (msg: string) => setRes({ ok: false, system: true, errors: [msg], emails: [], fixes: [], ignored: [] });
    if (file.size > MAX_BYTES) {
      sys(`This file is ${(file.size / 1048576).toFixed(1)} MB. The live app accepts files up to 4 MB and 1,500 invitations per upload. A real campaign is 12 to 15 creators; for very large test files (like the 100k personas), run them locally with "pnpm stress".`);
      setTimeout(() => document.getElementById("check")?.scrollIntoView({ behavior: "smooth" }), 50);
      return;
    }
    setBusy(true);
    const fd = new FormData();
    fd.append("file", file);
    if (withReplies) {
      const list = Object.entries(replies).flatMap(([inviteId, text]) =>
        text.split(/\n\s*-{3,}\s*\n/).map((t, i) => ({ inviteId, round: i + 1, text: t.trim() })).filter((r) => r.text));
      fd.append("replies", JSON.stringify(list));
    }
    try {
      const r = await fetch("/api/run", { method: "POST", body: fd });
      const isJson = (r.headers.get("content-type") || "").includes("application/json");
      if (isJson) setRes(await r.json());
      else if (r.status === 413) sys("The file is larger than the server accepts (4 MB). Nothing was sent.");
      else if (r.status === 504) sys("The run took longer than the server allows (60 seconds). Nothing was sent. Try a smaller file.");
      else sys(`The server returned an error (HTTP ${r.status}). Nothing was sent. Try again.`);
    } catch {
      sys("The server could not be reached. Nothing was sent. Check your connection and try again.");
    }
    setBusy(false);
    setTimeout(() => document.getElementById("check")?.scrollIntoView({ behavior: "smooth" }), 50);
  }

  const step = !res ? (file ? 2 : 1) : 3;
  const stopped = res && !res.ok;
  const mails = res ? res.emails.filter((e) => box === "all" || (box === "manager" ? ["summary", "escalation", "rejection"].includes(e.kind) : !["summary", "escalation", "rejection"].includes(e.kind))) : [];

  return (
    <div className="page">
      <div className="mast"><span><b>Glowleaf</b> · Creator Desk</span><span>Mumbai · Influencer outreach</span></div>

      <section className="hero">
        <div>
          <h1>Lock every creator <em>in a day,</em> never above the approved fee.</h1>
          <p>Upload the campaign roster. Each creator is offered their standard fee, negotiated within their approved maximum, chased once, and accounted for in one summary to the brand manager.</p>
        </div>
        <aside className="rules">
          <h3>House rules</h3>
          <ol>
            <li>Offer the standard fee on file.</li>
            <li>Agree to any ask up to the approved maximum.</li>
            <li>Above it: counter once at the maximum, then a polite no.</li>
            <li>A deal needs a clear yes to a specific fee.</li>
            <li>Exclusivity or ad reuse goes to the manager, undecided.</li>
            <li>Unclear: ask once, then treat as no.</li>
            <li>Silent: one reminder, then no response.</li>
            <li>Opt-out: never emailed again.</li>
            <li>Bad file: nothing goes out.</li>
          </ol>
        </aside>
      </section>

      <ol className="spine" aria-label="Progress">
        <li className={step === 1 ? "on" : "done"}><span>01</span>Upload roster</li>
        <li className={stopped ? "stop" : step === 2 ? "on" : step > 2 ? "done" : ""}><span>02</span>{stopped ? "File rejected" : "Check file"}</li>
        <li className={res?.ok ? "on" : ""}><span>03</span>Outcome</li>
      </ol>

      <section className="sec">
        <header><strong>01</strong>Upload</header>
        <div>
          <label className={`slot ${over ? "over" : ""}`} onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); pick(e.dataTransfer.files?.[0]); }}>
            <input type="file" accept=".xlsx,.xls" aria-label="Campaign roster (.xlsx)" onChange={(e) => pick(e.target.files?.[0])} />
            <div className="big">{file ? "Roster ready." : "Drop the campaign roster here, or click to choose."}</div>
            <div className={file ? "file" : "faint mono"} style={{ marginTop: 8, fontSize: 13 }}>{file ? `${file.name} · ${(file.size / 1024).toFixed(1)} KB` : "Excel (.xlsx) in the Glowleaf template format"}</div>
          </label>
          <div className="actions">
            <button className={`go ${busy ? "busy" : ""}`} disabled={!file || busy} onClick={() => run(false)}>{busy ? "Working…" : "Run outreach →"}</button>
            <span className="dl muted">Try: <a href="/sample-roster.xlsx" download>sample roster</a> · <a href="/test-cases.xlsx" download>12 tricky replies</a> · <a href="/personas-500.xlsx" download>500 personas</a> · <a href="/broken-roster.xlsx" download>broken file</a></span>
          </div>
          <details className="fmt">
            <summary>What the file needs</summary>
            <div className="cols">
              <div><h4>Creators</h4><code>creator_id · name · email<br />niche · standard_fee · max_fee</code></div>
              <div><h4>Invitations</h4><code>invite_id · creator_id · campaign<br />deliverables · post_deadline<br />manager_email</code></div>
              <div><h4>Replies <span className="faint">(optional)</span></h4><code>invite_id · round · reply</code><p className="muted" style={{ margin: "6px 0 0", fontSize: 13 }}>Simulates what creators write back. A missing round means they went quiet.</p></div>
            </div>
            <p className="muted" style={{ fontSize: 13 }}>Emails are simulated: shown below, not delivered. Fees like ₹12,000 or 12k are read correctly; blank rows, extra columns and extra sheets are skipped and listed.</p>
          </details>
        </div>
      </section>

      {res && (
        <section className="sec" id="check">
          <header><strong>02</strong>Check</header>
          <div>
            {!res.ok && res.system ? (
              <>
                <h2 className="bad">Couldn&rsquo;t run this file.</h2>
                <p className="muted">{res.errors[0]}</p>
              </>
            ) : !res.ok ? (
              <>
                <h2 className="bad">Stopped. Nothing was sent to any creator.</h2>
                <p className="muted">{res.emails.length ? `The brand manager (${res.emails.map((e) => e.to).join(", ")}) was told what to fix.` : "No valid manager email was found, so fix these and upload again."}</p>
                <ol className="errs">{res.errors.map((e, i) => <li key={i}>{e}</li>)}</ol>
              </>
            ) : (
              <>
                <h2>File accepted.</h2>
                <p className="muted">{res.outcomes.length} invitation{res.outcomes.length === 1 ? "" : "s"} checked against the roster. Every creator has an email, every invite has a manager.</p>
              </>
            )}
            {res.fixes.length > 0 && !hide.fix && (
              <div className="note fix" role="status">
                <h4>We cleaned up {res.fixes.length} thing{res.fixes.length === 1 ? "" : "s"}</h4>
                <ul>{res.fixes.map((f, i) => <li key={i}>{f}</li>)}</ul>
                <button className="ghost x" onClick={() => setHide({ ...hide, fix: true })}>Dismiss</button>
              </div>
            )}
            {res.ignored.length > 0 && !hide.ign && (
              <div className="note" role="status">
                <h4>We ignored {res.ignored.length} thing{res.ignored.length === 1 ? "" : "s"}</h4>
                <ul>{res.ignored.map((f, i) => <li key={i}>{f}</li>)}</ul>
                <button className="ghost x" onClick={() => setHide({ ...hide, ign: true })}>Dismiss</button>
              </div>
            )}
          </div>
        </section>
      )}

      {res?.ok && (
        <section className="sec">
          <header><strong>03</strong>Outcome</header>
          <div>
            <div className="tally">
              {STATUSES.map((s) => <span key={s}><b>{res.outcomes.filter((o) => o.status === s).length}</b>{LABEL[s]}</span>)}
            </div>
            <div className="receipt">
              <div className="lbl">Creator outreach summary · to {[...new Set(res.emails.filter((e) => e.kind === "summary").map((e) => e.to))].join(", ")}</div>
              <pre>{res.summaryText}</pre>
              <button className="ghost copy" onClick={() => { navigator.clipboard?.writeText(res.summaryText); setCopied(true); setTimeout(() => setCopied(false), 1400); }}>{copied ? "Copied" : "Copy"}</button>
            </div>

            <div className="ledger">
              {res.outcomes.map((o) => (
                <div key={o.inviteId} className={`row ${open === o.inviteId ? "open" : ""}`}>
                  <button aria-expanded={open === o.inviteId} onClick={() => setOpen(open === o.inviteId ? null : o.inviteId)}>
                    <span className="id">{o.inviteId}</span>
                    <span className="who">{o.creatorName || o.creatorId}<small>{o.creatorId}</small></span>
                    <span><span className={`stamp ${o.status}`}>{o.status}</span></span>
                    <span className="fee">{o.status === "CONFIRMED" && o.fee !== null ? inr(o.fee) : "–"}</span>
                    <span className="why">{o.reason}</span>
                    <span className="chev" aria-hidden>+</span>
                  </button>
                  {open === o.inviteId && (
                    <div className="thread">
                      <ol className="tl">
                        {o.thread.map((t, i) => (
                          <li key={i} className={t.from}>
                            <div className="who">{t.from === "creator" ? o.creatorName || "Creator" : t.from === "manager" ? "To brand manager" : t.from === "system" ? "Waiting" : `Glowleaf · ${KIND[t.kind] ?? t.kind}`}</div>
                            {t.from === "creator" ? (
                              <><div className="quote">“{t.text}”</div>{t.read && <span className="read">Read as: {t.read}</span>}</>
                            ) : t.from === "system" ? (
                              <div className="body">{t.text}</div>
                            ) : (
                              <details><summary><span className="sub">{t.subject}</span></summary><div className="body">{t.text}</div></details>
                            )}
                          </li>
                        ))}
                      </ol>
                      <div className="sim">
                        <div className="limits">Standard {inr(o.standardFee)} · Max {inr(o.maxFee)}<br />{o.creatorEmail}</div>
                        <label htmlFor={`r-${o.inviteId}`}>Try a different reply</label>
                        <textarea id={`r-${o.inviteId}`} placeholder={"e.g. I'd need 15k for this\n---\nok fine"} value={replies[o.inviteId] ?? ""} onChange={(e) => setReplies({ ...replies, [o.inviteId]: e.target.value })} />
                        <p>Separate rounds with a line of ---. Leave a round empty for silence.</p>
                        <button className="go small" disabled={busy} onClick={() => run(true)}>Replay with this reply</button>
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {res && res.emails.length > 0 && (
        <section className="sec">
          <header><strong>04</strong>Outbox<br /><span style={{ textTransform: "none", letterSpacing: 0 }}>{res.emails.length} emails</span></header>
          <div>
            <div className="tabs" role="tablist">
              {(["all", "creators", "manager"] as const).map((t) => (
                <button key={t} role="tab" aria-selected={box === t} className={box === t ? "on" : ""} onClick={() => setBox(t)}>{t === "all" ? "All" : t === "creators" ? "To creators" : "To manager"}</button>
              ))}
            </div>
            {mails.map((e, i) => (
              <div key={i} className={`mail ${["summary", "escalation", "rejection"].includes(e.kind) ? "mgr" : ""}`}>
                <div className="k">{KIND[e.kind] ?? e.kind}</div>
                <details>
                  <summary><div className="s">{e.subject}</div><div className="t">to {e.to}</div></summary>
                  <pre>{e.body}</pre>
                </details>
              </div>
            ))}
          </div>
        </section>
      )}

      <footer className="colophon">
        <span>Fee limits are enforced in code. The AI only reads replies.</span>
        <span>API: POST /api/run · field “file”</span>
      </footer>
    </div>
  );
}
