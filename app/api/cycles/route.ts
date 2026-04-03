import { NextRequest } from "next/server";
import { supabase } from "@/lib/supabase";

export async function GET() {
  try {
    const { data: cyclesData, error: cyclesError } = await supabase
      .from("cycles")
      .select("*")
      .order("start_date", { ascending: false });

    if (cyclesError) {
      return Response.json({ cycles: [], carryForwardBalance: 0, debug: cyclesError.message });
    }

    let carryForwardBalance = 0;
    try {
      const { data: cfData } = await supabase
        .from("carry_forward")
        .select("amount");
      if (cfData && Array.isArray(cfData)) {
        carryForwardBalance = cfData.reduce((sum, cf) => sum + Number(cf.amount || 0), 0);
      }
    } catch {
      // ignore
    }

    return Response.json({ cycles: cyclesData || [], carryForwardBalance });
  } catch (err) {
    return Response.json({ cycles: [], carryForwardBalance: 0, error: "Internal error" });
  }
}

export async function POST(req: NextRequest) {
  const body = await req.json();
  const { start_date, end_date, total_budget } = body;

  if (!start_date || !end_date || total_budget == null) {
    return Response.json({ error: "Missing required fields" }, { status: 400 });
  }

  // Enforce only one active cycle
  const { data: existing } = await supabase
    .from("cycles")
    .select("id")
    .eq("status", "active")
    .single();

  if (existing) {
    return Response.json(
      { error: "يوجد دورة نشطة بالفعل. أغلق الدورة الحالية أولاً." },
      { status: 409 }
    );
  }

  // Get carry_forward balance
  let carryForwardBalance = 0;
  try {
    const { data: cfData } = await supabase
      .from("carry_forward")
      .select("amount");
    if (cfData) {
      carryForwardBalance = cfData.reduce((sum, cf) => sum + Number(cf.amount), 0);
    }
  } catch {
    // ignore
  }

  const newTotalBudget = Number(total_budget) + carryForwardBalance;

  const { data, error } = await supabase
    .from("cycles")
    .insert({ start_date, end_date, total_budget: newTotalBudget, status: "active" })
    .select()
    .single();

  if (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }

  // Clear carry_forward after adding to new cycle
  if (carryForwardBalance > 0) {
    try {
      await supabase.from("carry_forward").delete().neq("id", "00000000-0000-0000-0000-000000000000");
    } catch {
      // ignore
    }
  }

  return Response.json({ ...data, carryForwardAdded: carryForwardBalance }, { status: 201 });
}
