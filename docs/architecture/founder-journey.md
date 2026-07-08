# Founder journey & investor-targeting guarantee

Owner: `apps/agent-founder-copilot` (port **8090**), fronted by the `web-founder`
BFF routes under `/api/founder/*`. This document is the contract for the
indispensable founder actions and the rule that a shared project reaches **only
the investors the founder chose**.

## The canonical journey

The Founder Studio (`apps/web-founder/src/app/studio/page.tsx`) drives one
uniform, two-phase loop — **propose → review/edit → apply** — over a fixed set of
actions. Every action is reviewable before it writes; nothing is persisted
without the founder confirming it.

| # | Step | Endpoint | Writes? | Purpose |
|---|------|----------|---------|---------|
| 1 | Describe / qualify | `POST /qualify` | no | Intake free text + answers → dossier, completeness, gap questions |
| 2 | Fill gaps | `POST /qualify` | no | Re-score after the founder answers |
| 3 | Generate dossier | `POST /generate` | no | Deliverables + investor readiness + proposed export **actions** |
| 4 | Present & publish | `POST /plan` → `POST /apply` | **yes** | Create the campaign (DRAFT), set keywords, publish (ACTIVE) |
| 5 | Match investors | `POST /match` | no | Investors whose declared sectors overlap the project keywords |
| 6 | Share | `POST /apply` (`shareWithInvestors`) | **yes** | Notify **only the chosen investors** |

`POST /invoke` is the same engine in one shot (plan + apply, no review) and is
used by the chat copilot. All write paths resolve the **founder identity from the
Bearer JWT** (`founderId` claim, else `sub` → `Founder` lookup); the client
cannot inject a foreign `founderId` or `campaignId` — `applyPlan` overrides both
from the authenticated context.

## Aligned, uniform action model

Every action — whether typed as a free-form prompt or clicked in the Studio — is
a single `PlannedAction` shape:

```ts
{ id, tool, resource, label, summary, fields, editable[], destructive?, readonly? }
```

The planner (`planFounder`) maps intent → an ordered, de-duplicated tool list;
`buildPlan` turns each into a reviewable action with prefilled, editable content;
`applyPlan` executes them and streams `CopilotChunk`s
(`tool_call → tool_result → token… → done`). This makes the surface **flexible**
(any subset of actions, any order the planner allows) yet **uniform** (one shape,
one review path, one streaming contract). Sharing is now a first-class planned
action too, reachable from a prompt (`"share my project with investors"`) — not
just the Studio panel.

## The targeting guarantee (the important invariant)

`shareWithInvestors` enforces, in this order:

1. **A project to share** — `campaignId` is required (resolved server-side from
   the founder's own latest campaign; never taken from client input).
2. **Ownership** — the campaign must exist and, when the founder identity is
   known, belong to that founder (`campaign.founderId === founderId`), else
   `not your project`.
3. **Recipients are real investors** — the chosen `investorUserIds` are
   de-duplicated and then **intersected with actual `Investor` records**. Any id
   that is not an investor (or unknown) is dropped into `skipped` and notified to
   no one.
4. **Exactly-once delivery** — one `Notification` per surviving recipient, with
   `metadata.founderId` + `campaignSlug` so the investor can open the founder
   profile (`GET /api/founders/:id`).

Result returned to the founder:
`{ ok, shared, requested, skipped[], recipients[] }`. The net effect: **the
profile is delivered to the chosen investors and to no one else** — not to
unchosen matches, not to non-investor users, not twice.

This is intentionally one-directional: founders never receive investor data; the
only thing that crosses to an investor is a notification pointing at a public
founder profile + published project.

## Validation

`apps/agent-founder-copilot/test/founder-journey.integration.test.ts`
(`pnpm --filter @fundos/agent-founder-copilot test`) runs against an in-memory
Prisma mock and asserts:

- **Journey** — `present + publish` streams a well-formed chunk contract
  (every `tool_call` has a matching `tool_result`, ends in `done`, no `error`)
  and the campaign lands `ACTIVE` for the founder with non-empty keywords.
- **Flexibility** — `"share my project with investors"` yields a first-class
  `shareWithInvestors` planned action.
- **Matching** — only sector-overlapping investors are returned.
- **Targeting** — choosing 2 of 3 investors (plus a bogus non-investor id)
  notifies **exactly the 2 chosen investors**; the third investor and the bogus
  id receive nothing; the notification carries the profile pointer.
- **Ownership** — a campaign the founder does not own is refused (nobody
  notified).
- **Idempotency** — duplicate ids collapse to one notification per investor.

Plus the existing `dossier.regression.test.ts`. Full suite: **12 passing**.
`tsc --noEmit` and `biome check` are clean on the changed files.
