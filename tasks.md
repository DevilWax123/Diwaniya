# Diwaniya Budget Manager — Project Milestones & Tasks

---

## Milestone 1 — Project Scaffolding & Infrastructure

Set up the foundational layer that every subsequent milestone depends on. Nothing functional is built here, but everything that follows builds on top of it.

- [ ] Initialize Next.js App Router project with TypeScript and Tailwind CSS
- [ ] Set `dir="rtl"` and `lang="ar"` on the root `<html>` element in `layout.tsx`
- [ ] Install and configure an Arabic web font (e.g. IBM Plex Arabic or Noto Kufi Arabic) via Tailwind
- [ ] Create Supabase project and define the `cycles` table with columns: `id`, `start_date`, `end_date`, `total_budget`, `cleaning_cost`, `status` enum (`active` | `closed`)
- [ ] Create the `transactions` table with `category` enum (`recurring` | `asset` | `loan_repayment` | `loan_issued`), `type` enum (`fixed` | `discretionary`), and `status` enum (`approved` | `pending_withdrawal` | `withdrawn`)
- [ ] Create the `loans` table with `status` enum (`outstanding` | `repaid`) and foreign keys to `cycles`
- [ ] Add `loan_ref_cycle_id` nullable foreign key on `transactions` referencing `cycles`
- [ ] Configure Row Level Security (RLS) policies on all tables
- [ ] Define `.env.local` variables: `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `OPENAI_API_KEY`, `SESSION_PASSWORD`
- [ ] Install `iron-session` and create session config (`lib/session.ts`) with 7-day TTL
- [ ] Build `/login` page with password form
- [ ] Create `POST /api/auth/login` route that validates password against env var and sets session cookie
- [ ] Create `POST /api/auth/logout` route that destroys the session
- [ ] Create auth middleware (`middleware.ts`) that redirects unauthenticated requests to `/login`
- [ ] Deploy project to Vercel and set all environment variables in the dashboard
- [ ] Verify Vercel → Supabase connection is live in production

---

## Milestone 2 — Cycle Management & Budget Engine

Establish the core financial logic that all three pages depend on. Without a working cycle and correct budget calculations, nothing else can be validated.

- [ ] Create `GET /api/cycles` route returning all cycles ordered by `start_date` desc
- [ ] Create `POST /api/cycles` route to create a new cycle; enforce only one `active` cycle at a time (reject or auto-close previous)
- [ ] Create `PATCH /api/cycles/[id]` route to update `total_budget`, `cleaning_cost`, or `status`
- [ ] Build cycle management UI page (`/cycles`) with a form to create a new cycle (fields: `start_date`, `end_date`, `total_budget`, `cleaning_cost`)
- [ ] Display list of all cycles with their status; allow editing `total_budget` and `cleaning_cost` on non-closed cycles
- [ ] Implement `getBudgetState(cycleId)` utility that queries the DB and returns:
  - `total_budget`, `cleaning_cost`
  - `fixed_costs_total` (cleaning + any other fixed entries)
  - `loan_obligations` (sum of outstanding `loan_repayment` entries for this cycle)
  - `discretionary_spent` (sum of approved discretionary transactions)
  - `discretionary_remaining`
- [ ] Create `GET /api/cycles/[id]/budget` route that returns the full budget state object
- [ ] Implement loan carry-forward logic: when a cycle is closed with outstanding loans, auto-insert a `loan_repayment` transaction (type: `fixed`) into the next active cycle
- [ ] Implement `getActiveCycle()` helper used by all pages and API routes to resolve the current cycle

---

## Milestone 3 — Digital Ledger (Page 2)

Build the source of truth for all financial data before wiring up the AI, so the persistence layer is validated independently.

- [ ] Create `GET /api/transactions` route with query params: `cycle_id`, `category`, `status`
- [ ] Create `POST /api/transactions` route to manually insert a transaction (used internally and by AI route later)
- [ ] Create `PATCH /api/transactions/[id]/status` route to advance status (`approved` → `pending_withdrawal` → `withdrawn`); reject invalid transitions
- [ ] Build `/ledger` page with RTL transaction table showing columns: التاريخ | البند | المبلغ | النوع | الفئة | الحالة
- [ ] Implement filter bar: cycle selector dropdown, category filter, status filter
- [ ] Default cycle selector to the active cycle; allow switching to any historical cycle
- [ ] Render status as a badge with distinct colors per value
- [ ] Add status advancement button per row (only show valid next-state action, not all options)
- [ ] Render summary row at the bottom of the table: total spent, total fixed, total discretionary, loans issued, loans repaid
- [ ] Format all amounts as SAR with Arabic-style number display

---

## Milestone 4 — AI Financial Consultant (Page 1)

Integrate the AI layer on top of the validated data and budget engine from Milestones 2 and 3.

- [ ] Build `buildAIContext(cycleId)` function that assembles the full runtime context JSON (cycle info, fixed costs, discretionary state, outstanding loans, last 10 transactions, historical per-cycle summaries)
- [ ] Write the Arabic system prompt template (role: خبير محاسبي للديوانية) with slots for injected context and behavioral rules
- [ ] Create `POST /api/ai/chat` route that:
  - Accepts `{ messages: [] }` (full session history)
  - Builds context and injects into system prompt
  - Calls OpenAI Responses API with `gpt-5.4`
  - Returns the assistant reply
- [ ] In the API route, after receiving the AI reply, detect and parse the `{"action": "log_transaction", ...}` JSON block
- [ ] If a `log_transaction` block is found, write the transaction to Supabase and strip the block from the returned message string
- [ ] Build the RTL chat interface on `/` (home page):
  - Message list rendering user and AI bubbles, right-aligned for user
  - Text input fixed at the bottom, RTL
  - Typing indicator (animated) while awaiting AI response
- [ ] Maintain full conversation history in React state; send entire history on each message submission
- [ ] Display a "تم التسجيل في السجل ✓" badge on any AI message that triggered a transaction write
- [ ] Build the persistent side panel showing live budget state: total balance, fixed costs remaining, discretionary spent, discretionary remaining
- [ ] Refresh the side panel budget state after every AI turn that wrote a transaction
- [ ] Reset conversation history on page reload (no persistence required)

---

## Milestone 5 — Bank Reconciliation (Page 3)

Build the final page, which is purely derived from data already established in Milestones 2 and 3.

- [ ] Create `GET /api/reconciliation/[cycleId]` route returning:
  - `ledger_balance = cycle_budget - sum(all approved transactions)`
  - `bank_balance = cycle_budget - sum(withdrawn transactions)`
  - `pending_gap = bank_balance - ledger_balance`
  - List of all `pending_withdrawal` transactions
- [ ] Build `/reconciliation` page with three prominently displayed balance cards: رصيد السجل | الرصيد الفعلي في البنك | الفارق المعلق
- [ ] Add explanatory label under الفارق المعلق: "هذه المبالغ معتمدة لكن لم تُسحب بعد"
- [ ] Render the pending withdrawal table with a "تأكيد السحب" button per row; clicking it calls `PATCH /api/transactions/[id]/status` and refreshes balances
- [ ] Add cycle selector to view any historical cycle's final reconciled state (read-only for closed cycles)
- [ ] Build the AI insight block: call the AI with the pending gap data and flag any items pending longer than 14 days; display the response as a non-interactive insight card

---

## Milestone 6 — Polish & Production Readiness

Harden the app for real use by the group.

- [ ] RTL visual QA pass: check text alignment, icon placement, and reading direction on all pages
- [ ] Audit all SAR amount displays for consistent formatting across pages
- [ ] Verify session expiry: cookie expires after 7 days and redirects to `/login`
- [ ] Verify all protected routes return 401 / redirect without a valid session
- [ ] Add loading skeletons or spinners for all async data fetches
- [ ] Handle AI API timeout: show an Arabic error message and allow the user to retry
- [ ] Handle Supabase errors gracefully on all mutation routes with user-facing Arabic error messages
- [ ] Test layout on common mobile screen sizes (375px, 390px, 414px widths)
- [ ] Fix any overflow, wrapping, or tap-target issues on mobile
- [ ] End-to-end smoke test on production: create a cycle, chat with AI to approve a purchase, verify it appears in the ledger, mark as withdrawn, verify reconciliation page updates
