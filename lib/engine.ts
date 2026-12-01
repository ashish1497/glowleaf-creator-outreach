import { classify } from "./classify";
import { parseWorkbook, type ParsedWorkbook } from "./parse";
import type { Creator, Email, Invitation, Outcome, Reply, RunResult } from "./types";
import { validate } from "./validate";

const inr = (n: number) => `₹${n.toLocaleString("en-IN")}`;
const tag = (id: string) => `[${id}]`;

export function findCreator(creators: Creator[], ref: string): Creator | undefined {
  const r = ref.trim().toLowerCase();
  return creators.find((c) => c.id.toLowerCase() === r) ?? creators.find((c) => c.name.toLowerCase() === r);
}

function brief(inv: Invitation) {
  return [
    inv.campaign && `Campaign: ${inv.campaign}`,
    inv.product && `Product: ${inv.product}`,
    inv.deliverables && `Deliverables: ${inv.deliverables}`,
    inv.deadline && `Posting deadline: ${inv.deadline}`,
  ]
    .filter(Boolean)
    .join("\n");
}

// Runs one invitation through the negotiation rules. Replies are consumed in
// round order; running out of replies while waiting means "no reply".
export async function negotiate(inv: Invitation, c: Creator, replies: Reply[], emails: Email[]): Promise<Outcome> {
  const log: string[] = [];
  const send = (e: Omit<Email, "inviteId">) => {
    emails.push({ inviteId: inv.inviteId, ...e });
    log.push(`sent ${e.kind} to ${e.to}`);
  };
  const toCreator = (kind: Email["kind"], subject: string, body: string) =>
    send({ kind, to: c.email, subject: `${tag(inv.inviteId)} ${subject}`, body: `Hi ${c.name || "there"},\n\n${body}\n\nThanks,\nGlowleaf Partnerships` });
  const done = (status: Outcome["status"], fee: number | null, reason: string): Outcome => {
    log.push(`${status}: ${reason}`);
    return { inviteId: inv.inviteId, creatorId: c.id, creatorName: c.name, status, fee, reason, log };
  };

  let offered = c.standardFee;
  let maxCountered = false;
  let clarified = false;
  let reminded = false;

  toCreator(
    "invite",
    `Collaboration with Glowleaf: ${inv.campaign || inv.product || "new campaign"}`,
    `We'd love to work with you on our next campaign.\n\n${brief(inv)}\n\nFee: ${inr(offered)}\n\nPlease reply with a clear yes to confirm at this fee, or tell us what works for you.`
  );

  const queue = [...replies].sort((a, b) => a.round - b.round);
  while (true) {
    const reply = queue.shift();
    if (!reply || !reply.text.trim()) {
      if (!reminded) {
        reminded = true;
        toCreator("reminder", "Reminder: Glowleaf collaboration", `Just following up on our offer of ${inr(offered)} for ${inv.campaign || "our campaign"}. Could you let us know if you're in?`);
        continue; // a later reply (if any) arrives after the reminder
      }
      return done("NO_RESPONSE", null, "no reply after one reminder");
    }

    const cl = await classify(reply.text, offered);
    log.push(`reply round ${reply.round} (${cl.source}): ${cl.intent}${cl.fee ? ` ${cl.fee}` : ""}${cl.extras.length ? ` extras=${cl.extras.join("+")}` : ""}`);

    switch (cl.intent) {
      case "optout":
        return done("DECLINED", null, "creator asked not to be emailed again; no further emails sent");
      case "decline":
        return done("DECLINED", null, "creator declined");
      case "extra_terms": {
        const what = cl.extras.length ? cl.extras.join(" and ") : "terms not in the brief";
        send({
          kind: "escalation",
          to: inv.managerEmail,
          subject: `ESCALATION ${tag(inv.inviteId)}`,
          body: `Creator: ${c.name} (${c.id}, ${c.email})\nCampaign: ${inv.campaign}\nThe creator asked for ${what}, which the brief does not cover. This needs your decision; nothing has been agreed or refused.\nCurrent offer: ${inr(offered)} (approved maximum ${inr(c.maxFee)}).\n\nTheir reply:\n"${reply.text}"`,
        });
        toCreator("holding", "Re: Glowleaf collaboration", `Thanks for your reply. Our brand manager will get back to you on ${what}.`);
        return done("ESCALATED", null, `asked for ${what}`);
      }
      case "accept": {
        const fee = cl.fee ?? offered;
        if (fee <= c.maxFee) {
          const agreed = fee;
          toCreator("confirm", "Confirmed: Glowleaf collaboration", `Confirmed at ${inr(agreed)}.\n\n${brief(inv)}`);
          return done("CONFIRMED", agreed, `creator said yes to ${inr(agreed)}`);
        }
        // "yes" but at a fee above max: treat as a counter
        cl.fee = fee;
      }
      // falls through
      case "counter": {
        const ask = cl.fee;
        if (ask === null) {
          if (!clarified) {
            clarified = true;
            toCreator("clarify", "Quick question", `Could you confirm the fee you're asking for? Our offer is ${inr(offered)}.`);
            continue;
          }
          return done("DECLINED", null, "still unclear after one clarification");
        }
        if (ask <= c.maxFee) {
          toCreator("confirm", "Confirmed: Glowleaf collaboration", `We can do ${inr(ask)}. Confirmed.\n\n${brief(inv)}`);
          return done("CONFIRMED", ask, `agreed to creator's ask of ${inr(ask)} (within maximum)`);
        }
        if (!maxCountered) {
          maxCountered = true;
          offered = c.maxFee;
          toCreator("counter_max", "Re: fee", `Thanks. The most we can offer for this campaign is ${inr(c.maxFee)}. Please reply with a clear yes if that works.`);
          continue;
        }
        toCreator("polite_no", "Re: fee", `Thank you for considering it. ${inr(c.maxFee)} is the most we can do, so we'll have to pass this time. We hope to work together soon.`);
        return done("DECLINED", null, `asked ${inr(ask)}, above maximum ${inr(c.maxFee)} after our one counter`);
      }
      case "unclear":
      default:
        if (!clarified) {
          clarified = true;
          toCreator("clarify", "Quick question", `Just to be sure: are you in for ${inr(offered)}? A simple yes or no is perfect.`);
          continue;
        }
        return done("DECLINED", null, "still unclear after one clarification");
    }
  }
}

export async function runWorkbook(p: ParsedWorkbook): Promise<RunResult> {
  // Resolve creators by ID or name before validating.
  const errors = validate({
    ...p,
    invitations: p.invitations.map((i) => ({ ...i, creatorId: findCreator(p.creators, i.creatorId)?.id ?? i.creatorId })),
  });
  if (errors.length) {
    const managers = [...new Set(p.invitations.map((i) => i.managerEmail).filter((e) => /@/.test(e)))];
    const emails: Email[] = managers.map((to) => ({
      inviteId: null,
      to,
      kind: "rejection",
      subject: "Creator outreach not started: problems in the uploaded file",
      body: `Nothing has been sent to any creator. Please fix these and upload again:\n\n${errors.map((e) => `- ${e}`).join("\n")}`,
    }));
    return { ok: false, errors, emails, sentToCreators: 0 };
  }

  const emails: Email[] = [];
  const outcomes: Outcome[] = [];
  for (const inv of p.invitations) {
    const c = findCreator(p.creators, inv.creatorId)!;
    const replies = p.replies.filter((r) => r.inviteId.toLowerCase() === inv.inviteId.toLowerCase());
    outcomes.push(await negotiate(inv, c, replies, emails));
  }

  const summaryLines = outcomes.map((o) => `${o.inviteId} | ${o.status} | ${o.status === "CONFIRMED" && o.fee !== null ? o.fee : "-"}`);
  const summaryText = summaryLines.join("\n");
  const managers = [...new Set(p.invitations.map((i) => i.managerEmail))];
  for (const m of managers) {
    const mine = outcomes.filter((o) => p.invitations.find((i) => i.inviteId === o.inviteId)?.managerEmail === m);
    emails.push({
      inviteId: null,
      to: m,
      kind: "summary",
      subject: "Creator outreach summary",
      body: mine.map((o) => `${o.inviteId} | ${o.status} | ${o.status === "CONFIRMED" && o.fee !== null ? o.fee : "-"}`).join("\n"),
    });
  }
  return { ok: true, errors: [], outcomes, emails, summaryLines, summaryText };
}

export async function runFile(buf: ArrayBuffer | Buffer, extraReplies: Reply[] = []): Promise<RunResult> {
  let p: ParsedWorkbook;
  try {
    p = parseWorkbook(buf);
  } catch {
    return { ok: false, errors: ["The file could not be read as an Excel workbook (.xlsx)."], emails: [], sentToCreators: 0 };
  }
  if (extraReplies.length) {
    const ids = new Set(extraReplies.map((r) => r.inviteId));
    p.replies = [...p.replies.filter((r) => !ids.has(r.inviteId)), ...extraReplies];
  }
  return runWorkbook(p);
}
