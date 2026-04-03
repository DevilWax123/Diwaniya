import { NextRequest } from "next/server";
import { supabase } from "@/lib/supabase";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id: cycleId } = await params;

  const { data: cycle, error: cycleError } = await supabase
    .from("cycles")
    .select("total_budget")
    .eq("id", cycleId)
    .single();

  if (cycleError || !cycle) {
    return Response.json({ error: "Cycle not found" }, { status: 404 });
  }

  const { data: transactions, error: txError } = await supabase
    .from("transactions")
    .select("id, date, item_name, amount_sar, category, type, status, due_date")
    .eq("cycle_id", cycleId)
    .order("due_date", { ascending: true, nullsFirst: false });

  if (txError) {
    return Response.json({ error: txError.message }, { status: 500 });
  }

  const rows = transactions ?? [];

  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);

  // Ledger balance = total_budget − expenses + loan_issued (income)
  const expenses = rows
    .filter((t) => t.category !== "loan_issued")
    .reduce((s, t) => s + (t.amount_sar ?? 0), 0);

  const loanIncome = rows
    .filter((t) => t.category === "loan_issued")
    .reduce((s, t) => s + (t.amount_sar ?? 0), 0);

  const ledger_balance = cycle.total_budget - expenses + loanIncome;

  // Bank balance = total_budget − expenses + loan_issued (income)
  const bankExpenses = rows
    .filter((t) => {
      if (t.category === "loan_issued") return false;
      if (t.status === "withdrawn") return true;
      if (t.status === "approved") return true;
      if (t.status === "pending_withdrawal") {
        if (t.due_date && new Date(t.due_date) > todayStart) return false;
        return true;
      }
      return false;
    })
    .reduce((s, t) => s + (t.amount_sar ?? 0), 0);

  // Add all loan_issued as income
  const bankIncome = rows
    .filter((t) => t.category === "loan_issued")
    .reduce((s, t) => s + (t.amount_sar ?? 0), 0);

  const bank_balance = cycle.total_budget - bankExpenses + bankIncome;

  // Pending transactions
  const pending_transactions = rows.filter(
    (t) => t.status === "pending_withdrawal"
  );

  // Scheduled = pending with future due_date
  const scheduled_transactions = pending_transactions.filter(
    (t) => t.due_date && new Date(t.due_date) > todayStart
  );
  const scheduled_gap = scheduled_transactions.reduce((s, t) => s + (t.amount_sar ?? 0), 0);

  // Pending gap = all pending
  const pending_gap = pending_transactions.reduce((s, t) => s + (t.amount_sar ?? 0), 0);

  // Loan obligations - all loan_repayment regardless of status
  const loan_obligations = rows
    .filter((t) => t.category === "loan_repayment")
    .reduce((s, t) => s + (t.amount_sar ?? 0), 0);

  // Loans issued - all loan_issued regardless of status
  const loans_issued = rows
    .filter((t) => t.category === "loan_issued")
    .reduce((s, t) => s + (t.amount_sar ?? 0), 0);

  // Discretionary spent - all non-loan_issued transactions regardless of status
  const discretionary_spent = rows
    .filter((t) => t.category !== "loan_issued")
    .reduce((s, t) => s + (t.amount_sar ?? 0), 0);

  // Discretionary remaining = total_budget + loans_issued - all expenses
  const discretionary_remaining = cycle.total_budget + loans_issued - discretionary_spent;

  return Response.json({
    ledger_balance,
    bank_balance,
    scheduled_gap,
    pending_gap,
    loans_issued,
    loan_obligations,
    discretionary_spent,
    discretionary_remaining,
    total_budget: cycle.total_budget,
  });
}
