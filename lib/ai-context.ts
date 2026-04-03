import { supabase } from "./supabase";
import { getBudgetState, getActiveCycle } from "./cycles";

export interface AIContext {
  cycle: {
    id: string;
    start_date: string;
    end_date: string;
    status: string;
  } | null;
  budget: {
    total_budget: number;
    fixed_costs_total: number;
    loan_obligations: number;
    discretionary_spent: number;
    discretionary_remaining: number;
  } | null;
  recent_transactions: Array<{
    id: string;
    date: string;
    item_name: string;
    amount_sar: number;
    category: string;
    type: string;
    status: string;
  }>;
  outstanding_loans: Array<{
    borrower_name: string;
    amount_sar: number;
    date: string;
    status: string;
  }>;
  historical_summaries: Array<{
    start_date: string;
    end_date: string;
    total_budget: number;
    total_spent: number;
  }>;
}

export async function buildAIContext(cycleId?: string): Promise<AIContext> {
  // Resolve cycle
  let cycle: AIContext["cycle"] = null;
  let resolvedCycleId = cycleId;

  if (!resolvedCycleId) {
    const active = await getActiveCycle();
    if (active) {
      resolvedCycleId = active.id;
      cycle = {
        id: active.id,
        start_date: active.start_date,
        end_date: active.end_date,
        status: active.status,
      };
    }
  } else {
    const { data } = await supabase
      .from("cycles")
      .select("id, start_date, end_date, status")
      .eq("id", resolvedCycleId)
      .single();
    if (data) cycle = data;
  }

  // Budget state
  const budget = resolvedCycleId ? await getBudgetState(resolvedCycleId) : null;

  // Last 10 transactions
  let recent_transactions: AIContext["recent_transactions"] = [];
  if (resolvedCycleId) {
    const { data } = await supabase
      .from("transactions")
      .select("id, date, item_name, amount_sar, category, type, status")
      .eq("cycle_id", resolvedCycleId)
      .order("date", { ascending: false })
      .limit(10);
    recent_transactions = data ?? [];
  }

  // Outstanding loans
  let outstanding_loans: AIContext["outstanding_loans"] = [];
  if (resolvedCycleId) {
    const { data } = await supabase
      .from("loans")
      .select("borrower_name, amount_sar, date, status")
      .eq("cycle_id", resolvedCycleId)
      .eq("status", "outstanding");
    outstanding_loans = data ?? [];
  }

  // Historical summaries (last 5 closed cycles)
  let historical_summaries: AIContext["historical_summaries"] = [];
  const { data: closedCycles } = await supabase
    .from("cycles")
    .select("id, start_date, end_date, total_budget")
    .eq("status", "closed")
    .order("start_date", { ascending: false })
    .limit(5);

  if (closedCycles && closedCycles.length > 0) {
    const summaries = await Promise.all(
      closedCycles.map(async (c) => {
        const { data: txs } = await supabase
          .from("transactions")
          .select("amount_sar")
          .eq("cycle_id", c.id)
          .eq("status", "approved");
        const total_spent = (txs ?? []).reduce((s, t) => s + (t.amount_sar ?? 0), 0);
        return {
          start_date: c.start_date,
          end_date: c.end_date,
          total_budget: c.total_budget,
          total_spent,
        };
      })
    );
    historical_summaries = summaries;
  }

  return { cycle, budget, recent_transactions, outstanding_loans, historical_summaries };
}

export function buildSystemPrompt(context: AIContext): string {
  const budgetLines = context.budget
    ? `- الميزانية الكلية: ${context.budget.total_budget} ريال
- التكاليف الثابتة: ${context.budget.fixed_costs_total} ريال
- التزامات القروض: ${context.budget.loan_obligations} ريال
- المصروف التقديري: ${context.budget.discretionary_spent} ريال
- المتبقي التقديري: ${context.budget.discretionary_remaining} ريال`
    : "لا توجد دورة نشطة حالياً.";

  const cycleLines = context.cycle
    ? `الدورة الحالية: ${context.cycle.start_date} إلى ${context.cycle.end_date} (${context.cycle.status === "active" ? "نشطة" : "مغلقة"})`
    : "لا توجد دورة نشطة.";

  const recentTxLines =
    context.recent_transactions.length > 0
      ? context.recent_transactions
          .map(
            (t) =>
              `  • [${t.id.substring(0,8)}] ${t.date} | ${t.item_name} | ${t.amount_sar} ريال | ${t.category} | ${t.type} | ${t.status}`
          )
          .join("\n")
      : "  لا توجد معاملات.";

  const loanLines =
    context.outstanding_loans.length > 0
      ? context.outstanding_loans
          .map((l) => `  • ${l.borrower_name}: ${l.amount_sar} ريال (${l.date})`)
          .join("\n")
      : "  لا توجد قروض قائمة.";

  const historyLines =
    context.historical_summaries.length > 0
      ? context.historical_summaries
          .map(
            (h) =>
              `  • ${h.start_date} → ${h.end_date}: ميزانية ${h.total_budget} ريال، مصروف ${h.total_spent} ريال`
          )
          .join("\n")
      : "  لا يوجد سجل تاريخي.";

  return `أنت خبير محاسبي للديوانية. مهمتك مساعدة أعضاء الديوانية في إدارة ميزانيتهم الشهرية باللغة العربية.

## الحالة المالية الحالية
${cycleLines}
${budgetLines}

## آخر 10 معاملات
${recentTxLines}

## القروض القائمة
${loanLines}

## ملخص الدورات السابقة
${historyLines}

## تعليمات مهمة جداً

عند تسجيل مصروف، يجب أن تسأل المستخدم عن اسم البند إذا كان غير واضح!
مثلاً:
- المستخدم: "500 ريال لعبده" ← اسأل: "ما هو سبب الصرف؟ ما اسم البند؟"
- المستخدم: "اشتريت حديد بـ 150" ← تأكد: "تم تسجيل 150 ريال لشراء حديد. هل correct؟"

بعد تأكيد المستخدم، سجل المعاملة:
{"action":"log_transaction","date":"2026-04-02","item_name":"اسم_البند","amount_sar":المبلغ,"category":"recurring","type":"discretionary"}

ملاحظات:
- category: recurring (مصروف متكرر), asset (أصل), loan_repayment (سداد قرض), loan_issued (قرض جديد)
- type: fixed (ثابت), discretionary (تقديري)
- لا تسجل أي معاملة بدون التأكد من صحة البيانات
- تأكد من أن المبلغ صحيح`;
}
