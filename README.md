# Glowleaf Creator Outreach

Upload a campaign roster (.xlsx). The system offers each creator their standard fee, negotiates within the approved maximum, chases non-responders once, escalates out-of-brief requests to the brand manager, and sends one summary when every invitation is accounted for.

## Input

- **Creators**: creator_id, name, email, niche, standard_fee, max_fee
- **Invitations**: invite_id, creator_id, campaign, deliverables, post_deadline, manager_email (matches the Glowleaf input template)
- **Replies** (optional, simulation): invite_id, round, reply. Missing replies mean the creator did not answer.

Header matching is forgiving (case, spaces and punctuation are ignored).

## Rules enforced in code

- Offer = standard fee. Ask up to max = agree. Ask above max = one counter at max, never above; still above = polite no.
- A deal exists only on a clear yes to a specific fee.
- Exclusivity or ad-reuse requests = `ESCALATION [INV-xxx]` email to the manager, neither agreed nor refused.
- Unclear reply = one clarification, still unclear = declined.
- No reply = one reminder, then `NO_RESPONSE`.
- Opt-out = no further emails.
- Every creator email subject starts with `[INV-xxx]`. Final email: `Creator outreach summary`, one line per invite: `INV-001 | CONFIRMED | 12000`.
- Invalid file (missing sheet, unknown creator, creator without email, invite without manager email) = manager is told what is wrong, nothing goes to creators.

The LLM (OpenRouter) only classifies replies. Fee limits are never left to the model. Default model `google/gemini-4-neon` (override with `OPENROUTER_MODEL`). Without `OPENROUTER_API_KEY` a rule-based classifier is used. Opt-outs and extra-term requests are always decided by rules, and any fee the model reports must appear in the reply.

## Messy files

| Tier | Examples | What happens |
|---|---|---|
| Blocking | Missing sheet or required column, creator not on the list, creator without email, invite without manager email, invalid email, duplicate invite or creator ID, unreadable fee, max below standard | Run stops. Manager gets the list. Zero emails to creators. |
| Cleaned | `₹12,000`, `12k`, `1.2L`, stray spaces, uppercase emails, lowercase invite IDs, creator named instead of ID | Fixed, run continues, each fix listed. |
| Ignored | Blank rows, extra columns, extra sheets, creators with no invitation, replies for unknown invites | Skipped, run continues, each listed. |

## Replies the rules handle

Emoji yes, Hinglish yes and no ("haan kar lenge", "nahi"), audience size that is not a fee ("500k followers"), two prices in one reply (asks once), hard lines above the maximum ("18k final"), pressure ("2 other offers"), opt-outs ("pls don't mail me"), ad usage and exclusivity requests, silence then a late reply.

`public/test-cases.xlsx` has 12 of these; `public/broken-roster.xlsx` shows a rejected file. `pnpm test` runs 98 checks.

## API

`POST /api/run` with multipart field `file` (.xlsx). Optional field `replies`: JSON `[{ "inviteId", "round", "text" }]`.
Returns `{ ok, outcomes, emails, summaryLines, summaryText }` or `{ ok: false, errors, emails }` (HTTP 422).

## Run

```bash
pnpm install
pnpm dev
pnpm test
```
