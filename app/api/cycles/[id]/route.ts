import { NextRequest } from "next/server";
import { supabase } from "@/lib/supabase";
import { getBudgetState } from "@/lib/cycles";

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;

  const { error } = await supabase.from("cycles").delete().eq("id", id);

  if (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }

  return Response.json({ success: true });
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const body = await req.json();
  const { total_budget, status } = body;

  // Build update object with only provided fields
  const updates: Record<string, unknown> = {};
  if (total_budget != null) updates.total_budget = total_budget;
  if (status != null) updates.status = status;

  if (Object.keys(updates).length === 0) {
    return Response.json({ error: "No fields to update" }, { status: 400 });
  }

  // If closing a cycle
  if (status === "closed") {
    // Calculate remaining budget
    const budget = await getBudgetState(id);
    const remaining = budget?.discretionary_remaining ?? 0;

    // Check for unpaid loan_repayment transactions - just notify, don't transfer
    const { data: unpaidLoans } = await supabase
      .from("transactions")
      .select("id, item_name, amount_sar")
      .eq("cycle_id", id)
      .eq("category", "loan_repayment")
      .neq("status", "withdrawn");

    // Store remaining balance
    if (remaining > 0) {
      await supabase.from("carry_forward").insert({
        cycle_id: id,
        amount: remaining,
        created_at: new Date().toISOString(),
      });
    }

    // Return info about unpaid loans if any
    if (unpaidLoans && unpaidLoans.length > 0) {
      return Response.json({ 
        ...updates, 
        warning: "يوجد قروض معلقة تحتاج لتسديد",
        unpaidLoans: unpaidLoans.map(l => `${l.item_name}: ${l.amount_sar} ريال`)
      });
    }
  }

  const { data, error } = await supabase
    .from("cycles")
    .update(updates)
    .eq("id", id)
    .select()
    .single();

  if (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }

  return Response.json(data);
}
