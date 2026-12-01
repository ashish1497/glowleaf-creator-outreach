import * as XLSX from "xlsx";
import type { Creator, Invitation, Reply } from "./types";

// Header matching is forgiving: lowercase, strip non-alphanumerics, then
// look for any of the candidate keys as a substring.
const norm = (s: unknown) => String(s ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");

type Row = Record<string, unknown>;

function pick(row: Row, candidates: string[], avoid: string[] = []): string {
  const keys = Object.keys(row);
  for (const c of candidates) {
    const exact = keys.find((k) => norm(k) === c);
    if (exact !== undefined) return cell(row[exact]);
  }
  for (const c of candidates) {
    const k = keys.find((k) => norm(k).includes(c) && !avoid.some((a) => norm(k).includes(a)));
    if (k !== undefined) return cell(row[k]);
  }
  return "";
}

function cell(v: unknown): string {
  if (v === null || v === undefined) return "";
  if (v instanceof Date) { const d = new Date(v.getTime() + 12 * 3600e3); return d.toISOString().slice(0, 10); }
  return String(v).trim();
}

export function toNumber(v: string): number {
  if (!v) return NaN;
  const s = v.toLowerCase().replace(/[₹,\s]|rs\.?|inr/g, "");
  const m = s.match(/^(\d+(?:\.\d+)?)(k|l|lakh|lac)?$/);
  if (!m) return NaN;
  const n = parseFloat(m[1]);
  if (m[2] === "k") return Math.round(n * 1000);
  if (m[2]) return Math.round(n * 100000);
  return n;
}

export type ParsedWorkbook = {
  sheetNames: string[];
  creatorsSheet: string | null;
  invitationsSheet: string | null;
  creators: Creator[];
  invitations: Invitation[];
  replies: Reply[];
  rawFees: { id: string; standard: string; max: string }[];
};

function findSheet(names: string[], words: string[]): string | null {
  for (const w of words) {
    const hit = names.find((n) => norm(n).includes(w));
    if (hit) return hit;
  }
  return null;
}

export function parseWorkbook(buf: ArrayBuffer | Buffer): ParsedWorkbook {
  const wb = XLSX.read(buf, { type: "buffer", cellDates: true });
  return parseSheets(wb);
}

export function parseSheets(wb: XLSX.WorkBook): ParsedWorkbook {
  const names = wb.SheetNames;
  const creatorsSheet = findSheet(names, ["creator", "roster", "influencer"]);
  const invitationsSheet = findSheet(names, ["invitation", "invite", "campaign"]);
  const repliesSheet = findSheet(names, ["repl", "response", "inbox"]);

  const rows = (name: string | null): Row[] =>
    name ? (XLSX.utils.sheet_to_json<Row>(wb.Sheets[name], { defval: "", raw: true }) as Row[]) : [];

  const rawFees: ParsedWorkbook["rawFees"] = [];
  const creators: Creator[] = rows(creatorsSheet)
    .map((r) => {
      const id = pick(r, ["creatorid", "id"]);
      const standard = pick(r, ["standardfee", "standard", "fee"], ["max"]);
      const max = pick(r, ["maximumfee", "maxfee", "approvedmax", "maximum", "max"]);
      rawFees.push({ id, standard, max });
      return {
        id,
        name: pick(r, ["name", "creatorname"]),
        email: pick(r, ["email", "creatoremail"]),
        niche: pick(r, ["niche", "category"]),
        standardFee: toNumber(standard),
        maxFee: toNumber(max),
      };
    })
    .filter((c) => c.id || c.name || c.email);

  const invitations: Invitation[] = rows(invitationsSheet)
    .map((r) => ({
      inviteId: pick(r, ["inviteid", "invitationid", "invite"], ["email"]),
      creatorId: pick(r, ["creatorid", "creator"], ["email", "name"]),
      campaign: pick(r, ["campaign"]),
      product: pick(r, ["product"]),
      deliverables: pick(r, ["deliverables", "deliverable", "expected", "deliver"]),
      deadline: pick(r, ["postingdeadline", "deadline", "postby", "date"]),
      managerEmail: pick(r, ["manageremail", "brandmanageremail", "reportto", "manager"]),
    }))
    .filter((i) => i.inviteId || i.creatorId);

  const replies: Reply[] = rows(repliesSheet)
    .map((r) => ({
      inviteId: pick(r, ["inviteid", "invite"]),
      round: Number(pick(r, ["round", "order", "seq"])) || 1,
      text: pick(r, ["reply", "replytext", "text", "message", "response"]),
    }))
    .filter((r) => r.inviteId);

  return { sheetNames: names, creatorsSheet, invitationsSheet, creators, invitations, replies, rawFees };
}
