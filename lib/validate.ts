import type { ParsedWorkbook } from './parse';

export const MAX_INVITES = 1500;

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

// Blocking problems only. Empty list = safe to contact creators.
// Creator references in invitations must already be resolved to creator IDs.
export function validate(p: ParsedWorkbook): string[] {
  const errors: string[] = [];
  const sheets = p.sheetNames.join(', ') || 'none';
  if (!p.creatorsSheet)
    errors.push(`Missing sheet: Creators (sheets found: ${sheets}).`);
  if (!p.invitationsSheet)
    errors.push(`Missing sheet: Invitations (sheets found: ${sheets}).`);
  if (errors.length) return errors;
  errors.push(...p.missingColumns);
  if (p.missingColumns.length) return errors;

  if (p.creators.length === 0) errors.push('The Creators sheet has no rows.');
  if (p.invitations.length > MAX_INVITES)
    errors.push(
      `This file has ${p.invitations.length.toLocaleString('en-IN')} invitations. One upload handles up to ${MAX_INVITES.toLocaleString('en-IN')} (a campaign is usually 12 to 15). Split the file and upload each part.`,
    );
  if (p.invitations.length === 0)
    errors.push('The Invitations sheet has no rows.');

  const ids = new Set<string>();
  p.creators.forEach((c, i) => {
    const who = c.id || c.name || `Creators row ${i + 2}`;
    if (!c.id) errors.push(`Creators row ${i + 2}: creator has no ID.`);
    else if (ids.has(c.id.toLowerCase()))
      errors.push(`Duplicate creator ID ${c.id}.`);
    else ids.add(c.id.toLowerCase());
    if (!c.email) errors.push(`Creator ${who} has no email address.`);
    else if (!EMAIL.test(c.email))
      errors.push(`Creator ${who} has an invalid email address: "${c.email}".`);
    const feeOk = (n: number) => Number.isFinite(n) && n > 0;
    if (!feeOk(c.standardFee))
      errors.push(`Creator ${who}: standard fee is missing or unreadable.`);
    if (!feeOk(c.maxFee))
      errors.push(`Creator ${who}: maximum fee is missing or unreadable.`);
    if (feeOk(c.standardFee) && feeOk(c.maxFee) && c.maxFee < c.standardFee)
      errors.push(
        `Creator ${who}: maximum fee (${c.maxFee}) is below the standard fee (${c.standardFee}).`,
      );
  });

  const seen = new Set<string>();
  p.invitations.forEach((inv, i) => {
    const who = inv.inviteId || `Invitations row ${i + 2}`;
    if (!inv.inviteId)
      errors.push(`Invitations row ${i + 2}: invitation has no invite ID.`);
    else if (seen.has(inv.inviteId))
      errors.push(`Duplicate invite ID ${inv.inviteId}.`);
    else seen.add(inv.inviteId);
    if (!inv.creatorId) errors.push(`${who}: no creator given.`);
    else if (!ids.has(inv.creatorId.toLowerCase()))
      errors.push(
        `${who}: creator ${inv.creatorId} is not on the Creators sheet.`,
      );
    if (!inv.managerEmail) errors.push(`${who}: no brand manager email.`);
    else if (!EMAIL.test(inv.managerEmail))
      errors.push(`${who}: invalid brand manager email "${inv.managerEmail}".`);
  });
  return errors;
}
