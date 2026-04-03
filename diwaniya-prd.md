# PRD: Diwaniya Budget Manager

## Summary

A private Arabic web app for a 12-member Diwaniya to manage a shared semi-annual budget. A single shared account gives authorized members access. The cycle budget and fixed cleaning cost must be configurable, not hardcoded. An AI agent acts as financial consultant: it evaluates purchase requests against remaining budget, fixed costs, and opportunity cost logic, then writes approved transactions directly to the ledger. All historical cycles are stored and analyzable. Bank balance is derived from the ledger, not entered manually.

---

## Core Constraints

| Parameter | Value |
|---|---|
| Members | 12 |
| Contribution | 100 SAR/person |
| Cycle budget | Configurable per cycle (default 1,200 SAR) |
| Cycle duration | 6 months |
| Fixed cost | Cleaning service — configurable per cycle (default 600 SAR) |
| Discretionary budget | Calculated dynamically: `cycle_budget - fixed_costs_total - loan obligations` |
| Language | Arabic (RTL) |
| Currency | SAR |
| Auth | Single shared account (one password, all authorized users) |

---

## Pages

### Page 1 — AI Financial Consultant (المستشار المالي)

**Purpose:** Members propose purchases; the AI decides and logs.

**AI System Prompt Context (injected at runtime):**
- Current cycle start date and end date
- Total cycle budget for the active cycle
- Fixed committed costs for the active cycle, including cleaning
- Discretionary available: `cycle_budget - fixed_costs_total - loan obligations - already-approved discretionary spending`
- All logged transactions from current cycle
- Any outstanding loans from previous cycles
- Historical spending summaries from past cycles

**AI Behavior Rules:**
1. On every message, recalculate: `available = cycle_budget - fixed_costs_total - loan obligations - sum(approved discretionary this cycle)`
2. Before approving, check: will this purchase leave enough for known upcoming costs in the cycle?
3. Apply opportunity cost warning: if purchase X uses >30% of discretionary budget, warn about what it forecloses
4. If a loan exists from a prior cycle, deduct repayment obligation from current discretionary before advising
5. On approval: emit a structured transaction object `{item, amount, category, date, approved_by: "AI"}` and write it to the ledger
6. On rejection: explain reason in plain Arabic with alternative suggestion if possible
7. AI can also answer analytical questions: "هل كان يجب علينا شراء X في الدورة الماضية؟" — pulling historical data to respond

**UI:**
- RTL chat interface
- Persistent context panel on side showing: current balance, fixed costs remaining, discretionary spent/remaining
- Typing indicator while AI processes
- Each AI approval message shows a "تم التسجيل في السجل ✓" confirmation badge

---

### Page 2 — Digital Ledger (السجل المالي)

**Purpose:** Transparent, immutable log of all transactions.

**Data Model per Transaction:**
```
id, cycle_id, date, item_name, amount_sar, category, type, status, created_by
```

**category values:** `recurring` | `asset` | `loan_repayment` | `loan_issued`
**type values:** `fixed` | `discretionary`
**status values:** `approved` | `pending_withdrawal` | `withdrawn`

**Behavior:**
- Transactions written here automatically when AI approves on Page 1
- Authorized members can manually update `status` from `approved` → `pending_withdrawal` → `withdrawn`
- Status change triggers bank balance recalculation on Page 3
- Loan entries: if group borrows from next cycle, it is logged as `loan_issued` with a `repay_by_cycle` field; the next cycle auto-carries a `loan_repayment` fixed entry
- Filter controls: by cycle, by category, by status
- Cycle selector: view current or any historical cycle
- Summary row at bottom of each cycle: total spent, total fixed, total discretionary, loans in/out

**Display columns:**
التاريخ | البند | المبلغ | النوع | الفئة | الحالة

---

### Page 3 — Bank Reconciliation (مطابقة الحساب البنكي)

**Purpose:** Show real cash position vs. ledger position.

**Balance Calculations:**

```
ledger_balance     = cycle_budget - sum(all approved transactions, current cycle)
bank_balance       = cycle_budget - sum(transactions where status = "withdrawn", current cycle)
pending_gap        = bank_balance - ledger_balance
```

**Display:**
- Three numbers prominently shown:
  - رصيد السجل (Ledger Balance)
  - الرصيد الفعلي في البنك (Estimated Bank Balance)
  - الفارق المعلق (Pending Gap) — with explanation: "هذه المبالغ معتمدة لكن لم تُسحب بعد"
- Transaction table: only `pending_withdrawal` items, with a "تأكيد السحب" button to mark as withdrawn
- Historical view: select any past cycle to see its final reconciled state
- AI insight block: the AI analyzes the pending gap and flags if it has been pending too long (>2 weeks)

---

## Data Architecture

### Cycles Table
```
id, start_date, end_date, total_budget, cleaning_cost, status (active|closed)
```

### Transactions Table
```
id, cycle_id, date, item_name, amount_sar, category, type, status, loan_ref_cycle_id (nullable)
```

### Loans Table
```
id, issued_in_cycle_id, amount, repay_in_cycle_id, status (outstanding|repaid)
```

### AI Context Builder (runtime, not stored)
On every AI call, build a context object:
```json
{
  "cycle": { "id": 3, "start": "2025-01-01", "end": "2025-06-30", "budget": 1200, "cleaning_cost": 600 },
  "fixed_costs": [{ "name": "تنظيف", "amount": 600, "status": "approved" }],
  "discretionary_spent": 150,
  "discretionary_remaining": 450,
  "outstanding_loans": [],
  "recent_transactions": [...last 10],
  "historical_summary": [...per-cycle totals]
}
```

### Budget Configuration
- Each cycle must allow setting `total_budget` and `cleaning_cost` when created or edited
- The app should derive discretionary capacity from those values instead of assuming `1,200` and `600`
- Historical cycles keep their own saved values so past calculations remain accurate

---

## AI Integration

**Model:** OpenAI `gpt-5.4` via OpenAI Responses API

**System prompt structure:**
1. Role: خبير محاسبي للديوانية
2. Injected financial context (from context builder above)
3. Behavioral rules (opportunity cost logic, loan deduction, approval/rejection format)
4. Output format instruction: when approving, always end message with a JSON block:
```json
{"action": "log_transaction", "item": "...", "amount": 0, "category": "asset|recurring", "type": "discretionary"}
```
The frontend parses this block, strips it from the displayed message, and writes to the DB.

**Conversation history:** Full current-session history passed on each call. Session resets on page reload (stateless between visits is acceptable).

---

## Auth

- Single hardcoded shared password (env variable) — no user table
- Session cookie valid for 7 days
- No role differentiation in V1; all logged-in users can mark withdrawals and chat with AI
- Future: add write-protected admin PIN for transaction deletion

---

## Tech Stack (Recommended)

| Layer | Choice |
|---|---|
| Frontend | Next.js (App Router) — RTL via `dir="rtl"` |
| Styling | Tailwind CSS |
| Backend | Next.js API routes |
| Database | Supabase (Postgres) |
| AI | OpenAI API (`gpt-5.4`) |
| Auth | Custom session cookie (iron-session) |
| Hosting | Vercel |

---

## Out of Scope (V1)

- Real bank API integration
- Push notifications
- Per-member contribution tracking (assumed all pay; no enforcement)
- Multi-Diwaniya support
- Mobile app
- Export to PDF/Excel
