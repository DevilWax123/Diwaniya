import { supabase } from "./supabase";

export interface Cycle {
  id: string;
  start_date: string;
  end_date: string;
  total_budget: number;
  status: "active" | "closed";
}

export interface BudgetState {
  total_budget: number;
  fixed_costs_total: number;
  loan_obligations: number;
  discretionary_spent: number;
  discretionary_remaining: number;
}

export async function getActiveCycle(): Promise<Cycle | null> {
  const { data, error } = await supabase
    .from("cycles")
    .select("*")
    .eq("status", "active")
    .single();

  if (error || !data) return null;
  return data as Cycle;
}

export async function getBudgetState(cycleId: string): Promise<BudgetState | null> {
  const { data: cycle, error: cycleError } = await supabase
    .from("cycles")
    .select("total_budget, cleaning_cost")
    .eq("id", cycleId)
    .single();

  if (cycleError || !cycle) return null;

  const { data: transactions, error: txError } = await supabase
    .from("transactions")
    .select("amount_sar, category, type, status")
    .eq("cycle_id", cycleId);

  if (txError) return null;

  const rows = transactions ?? [];

  // Fixed costs = cleaning_cost + sum of fixed-type approved transactions (excluding loan categories)
  const fixedTxTotal = rows
    .filter(
      (t) =>
        t.type === "fixed" &&
        t.status === "approved" &&
        t.category !== "loan_issued" &&
        t.category !== "loan_repayment"
    )
    .reduce((sum: number, t) => sum + (t.amount_sar ?? 0), 0);

  const fixed_costs_total = fixedTxTotal;

  // Loan obligations = sum of loan_repayment transactions (fixed, approved)
  const loan_obligations = rows
    .filter((t) => t.category === "loan_repayment" && t.status === "approved")
    .reduce((sum: number, t) => sum + (t.amount_sar ?? 0), 0);

  // Discretionary spent = sum of discretionary approved transactions
  const discretionary_spent = rows
    .filter((t) => t.type === "discretionary" && t.status === "approved")
    .reduce((sum: number, t) => sum + (t.amount_sar ?? 0), 0);

  const discretionary_remaining =
    cycle.total_budget - fixed_costs_total - loan_obligations - discretionary_spent;

  return {
    total_budget: cycle.total_budget,
    fixed_costs_total,
    loan_obligations,
    discretionary_spent,
    discretionary_remaining,
  };
}
