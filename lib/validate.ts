import type { ParsedWorkbook } from "./parse";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Returns a list of human-readable problems. Empty list = safe to contact creators.
export function validate(p: ParsedWorkbook): string[] {
  const errors: string[] = [];

  if (!p.creatorsSheet) errors.push(`Missing sheet: Creators (found sheets: ${p.sheetNames.join(", ") || "none"}).`);
  if (!p.invitationsSheet) errors.push(`Missing sheet: Invitations (found sheets: ${p.sheetNames.join(", ") || "none"}).`);
  if (errors.length) return errors;

  if (p.creators.length === 0) errors.push("The Creators sheet has no rows.");
  if (p.invitations.length === 0) errors.push("The Invitations sheet has no rows.");

  const byId = new Map<string, number>();
  p.creators.forEach((c, i) => {
    const row = i + 2;
    if (!c.id) errors.push(`Creators row ${row}: creator has no ID.`);
    else if (byId.has(c.id)) errors.push(`Creators row ${row}: duplicate creator ID ${c.id}.`);
    else byId.set(c.id, i);
    const who = c.id || c.name || `row ${row}`;
    if (!c.email) errors.push(`Creator ${who} has no email address.`);
    else if (!EMAIL.test(c.email)) errors.push(`Creator ${who} has an invalid email address: "${c.email}".`);
    if (!Number.isFinite(c.standardFee) || c.standardFee <= 0)
      errors.push(`Creator ${who} has no valid standard fee.`);
    if (!Number.isFinite(c.maxFee) || c.maxFee <= 0) errors.push(`Creator ${who} has no valid maximum fee.`);
    if (Number.isFinite(c.standardFee) && Number.isFinite(c.maxFee) && c.maxFee < c.standardFee)
      errors.push(`Creator ${who}: maximum fee (${c.maxFee}) is below the standard fee (${c.standardFee}).`);
  });

  const seenInv = new Set<string>();
  p.invitations.forEach((inv, i) => {
    const row = i + 2;
    const who = inv.inviteId || `Invitations row ${row}`;
    if (!inv.inviteId) errors.push(`Invitations row ${row}: invitation has no invite ID.`);
    else if (seenInv.has(inv.inviteId)) errors.push(`Duplicate invite ID ${inv.inviteId}.`);
    else seenInv.add(inv.inviteId);
    if (!inv.creatorId) errors.push(`${who}: no creator given.`);
    else if (!byId.has(inv.creatorId)) errors.push(`${who}: creator ${inv.creatorId} is not on the Creators sheet.`);
    if (!inv.managerEmail) errors.push(`${who}: no brand manager email.`);
    else if (!EMAIL.test(inv.managerEmail)) errors.push(`${who}: invalid brand manager email "${inv.managerEmail}".`);
  });

  return errors;
}
