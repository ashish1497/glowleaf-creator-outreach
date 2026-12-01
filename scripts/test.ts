import { readFileSync } from "fs";
import { runFile } from "../lib/engine";

async function main() {
  const good = await runFile(readFileSync("public/sample-roster.xlsx"));
  if (!good.ok) throw new Error("sample failed: " + good.errors.join("; "));
  console.log(good.summaryText);
  const expect = ["INV-001 | CONFIRMED | 12000", "INV-002 | DECLINED | -", "INV-003 | NO_RESPONSE | -", "INV-004 | ESCALATED | -", "INV-005 | CONFIRMED | 10000", "INV-006 | DECLINED | -"];
  const fails = expect.filter((l, i) => good.summaryLines[i] !== l);
  const badSubj = good.emails.filter((e) => e.kind !== "summary" && e.kind !== "escalation" && !e.subject.startsWith(`[${e.inviteId}]`));
  const esc = good.emails.find((e) => e.kind === "escalation");
  if (esc?.subject !== "ESCALATION [INV-004]") fails.push("escalation subject: " + esc?.subject);
  if (badSubj.length) fails.push("subjects without invite tag");
  const counter5 = good.emails.find((e) => e.inviteId === "INV-005" && e.kind === "counter_max");
  if (!counter5?.body.includes("10,000")) fails.push("INV-005 should be countered at max 10,000");

  const bad = await runFile(readFileSync("samples/bad-roster.xlsx"));
  console.log(bad.ok ? "bad: unexpectedly ok" : bad.errors.join("\n"));
  if (!bad.ok && bad.errors.length !== 3) fails.push("bad roster should report exactly 3 problems");
  if (bad.ok || bad.emails.some((e) => e.kind !== "rejection")) fails.push("bad roster should reject with no creator emails");
  const miss = await runFile(readFileSync("samples/missing-sheet.xlsx"));
  if (miss.ok) fails.push("missing sheet should reject");
  const junk = await runFile(Buffer.from("not an excel file"));
  if (junk.ok) fails.push("junk should reject");

  if (fails.length) { console.error("FAIL\n" + fails.join("\n")); process.exit(1); }
  console.log("ALL PASS");
}
main();
