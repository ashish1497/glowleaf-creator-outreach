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

`public/test-cases.xlsx` has 12 of these; `public/broken-roster.xlsx` shows a rejected file. `pnpm test` runs 107 checks.

## Persona stress test

`pnpm stress 100000` generates 100,000 seeded synthetic creators (name, city, niche, follower tier with tier-based fees) across 17 behaviours (yes, ask within or above max, hard line, decline, opt-out, ghost, late yes, exclusivity, ad usage, vague, two prices, audience brag...) and 9 writing styles (plain, formal, casual, Hinglish, emoji, shouty, email signature with phone number, quoted earlier thread, terse). Every persona carries its expected outcome; the script reports accuracy by behaviour and style and fails if any deal exceeds the maximum, any subject lacks its invite ID, or an opted-out creator is emailed again. Add `--xlsx file.xlsx` to export the personas in the upload format plus an Expected sheet. `public/personas-500.xlsx` is a 500-persona upload.

Latest run: 100,000 personas, 100% expected outcomes, 0 hard-guarantee violations. These personas come from templates written for this test, so 100% means the rules cover these phrasings, not every real reply; unseen phrasings fall back to one clarification, then a no.

## API

`POST /api/run` with multipart field `file` (.xlsx). Optional field `replies`: JSON `[{ "inviteId", "round", "text" }]`.
Returns `{ ok, outcomes, emails, summaryLines, summaryText }` or `{ ok: false, errors, emails }` (HTTP 422).

## Run

```bash
pnpm install
pnpm dev
pnpm test
```
