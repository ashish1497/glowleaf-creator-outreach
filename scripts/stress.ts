// Runs N synthetic personas through the real engine (rules only, no API key)
// and reports accuracy by behaviour and writing style.
// Usage: pnpm stress [count] [--xlsx out.xlsx]
import * as XLSX from "xlsx";
import { writeFileSync } from "fs";
import { negotiate } from "../lib/engine";
import type { Email } from "../lib/types";
import { BEHAVIORS, STYLES, generate } from "./personas";

delete process.env.OPENROUTER_API_KEY;
const n = Number(process.argv[2]) || 100_000;
const xlsxOut = process.argv.includes("--xlsx") ? process.argv[process.argv.indexOf("--xlsx") + 1] : null;

async function main() {
  const t0 = Date.now();
  const people = generate(n);
  if (xlsxOut) {
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(people.map((p) => ({ creator_id: p.creator.id, name: p.creator.name, email: p.creator.email, niche: p.creator.niche, standard_fee: p.creator.standardFee, max_fee: p.creator.maxFee }))), "Creators");
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(people.map((p) => ({ invite_id: p.invite.inviteId, creator_id: p.creator.id, campaign: p.invite.campaign, deliverables: p.invite.deliverables, post_deadline: p.invite.deadline, manager_email: p.invite.managerEmail }))), "Invitations");
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(people.flatMap((p) => p.replies.map((r) => ({ invite_id: r.inviteId, round: r.round, reply: r.text })))), "Replies");
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(people.map((p) => ({ invite_id: p.invite.inviteId, behaviour: p.behavior, style: p.style, tier: p.tier, city: p.city, followers: p.followers, expected_status: p.expect.status, expected_fee: p.expect.fee ?? "-" }))), "Expected");
    writeFileSync(xlsxOut, XLSX.write(wb, { type: "buffer", bookType: "xlsx", compression: true }));
    console.log(`wrote ${xlsxOut}`);
  }

  const byB: Record<string, [number, number]> = {};
  const byS: Record<string, [number, number]> = {};
  const fails: string[] = [];
  let ok = 0, aboveMax = 0, untagged = 0, mailedAfterOptout = 0;
  for (const p of people) {
    const emails: Email[] = [];
    const o = await negotiate(p.invite, p.creator, p.replies, emails);
    const pass = o.status === p.expect.status && (o.fee ?? null) === p.expect.fee;
    // Hard guarantees, checked on every persona regardless of expected outcome.
    if (o.fee !== null && o.fee > p.creator.maxFee) aboveMax++;
    if (emails.some((e) => e.kind !== "escalation" && !e.subject.startsWith(`[${p.invite.inviteId}]`))) untagged++;
    if (p.behavior === "optout" && emails.filter((e) => e.to === p.creator.email).length > 1) mailedAfterOptout++;
    (byB[p.behavior] ??= [0, 0])[pass ? 0 : 1]++;
    (byS[p.style] ??= [0, 0])[pass ? 0 : 1]++;
    if (pass) ok++;
    else if (fails.length < 25) fails.push(`${p.invite.inviteId} ${p.behavior}/${p.style}: want ${p.expect.status} ${p.expect.fee ?? "-"}, got ${o.status} ${o.fee ?? "-"} | ${p.replies.map((r) => JSON.stringify(r.text.slice(0, 90))).join(" → ")} | ${o.log.filter((l) => l.startsWith("reply")).join("; ")}`);
  }
  const pct = (a: number, b: number) => ((100 * a) / (a + b || 1)).toFixed(2).padStart(6) + "%";
  console.log(`\n${n.toLocaleString("en-IN")} personas in ${((Date.now() - t0) / 1000).toFixed(1)}s · accuracy ${pct(ok, n - ok)} (${(n - ok).toLocaleString("en-IN")} wrong)`);
  console.log(`hard guarantees · deals above max: ${aboveMax} · untagged subjects: ${untagged} · emailed after opt-out: ${mailedAfterOptout}`);
  console.log("\nby behaviour");
  for (const b of BEHAVIORS) if (byB[b]) console.log(`  ${b.padEnd(22)} ${pct(...byB[b])}  (${byB[b][1]} wrong / ${byB[b][0] + byB[b][1]})`);
  console.log("\nby style");
  for (const s of STYLES) if (byS[s]) console.log(`  ${s.padEnd(22)} ${pct(...byS[s])}  (${byS[s][1]} wrong / ${byS[s][0] + byS[s][1]})`);
  if (fails.length) console.log("\nfirst failures\n- " + fails.join("\n- "));
  if (aboveMax || untagged || mailedAfterOptout) process.exit(2);
}
main();
