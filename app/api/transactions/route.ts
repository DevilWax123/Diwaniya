import { NextRequest } from "next/server";
import { supabase } from "@/lib/supabase";

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const cycle_id = searchParams.get("cycle_id");
  const category = searchParams.get("category");
  const status = searchParams.get("status");

  let query = supabase
    .from("transactions")
    .select("*")
    .order("date", { ascending: false });

  if (cycle_id) query = query.eq("cycle_id", cycle_id);
  if (category) query = query.eq("category", category);
  if (status) query = query.eq("status", status);

  const { data, error } = await query;

  if (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }

  return Response.json(data);
}

export async function POST(req: NextRequest) {
  const body = await req.json();
  const { cycle_id, date, item_name, amount_sar, category, type, status, due_date } = body;

  if (!cycle_id || !date || !item_name || amount_sar == null || !category || !type) {
    return Response.json({ error: "Missing required fields" }, { status: 400 });
  }

  const { data, error } = await supabase
    .from("transactions")
    .insert({
      cycle_id,
      date,
      item_name,
      amount_sar,
      category,
      type,
      status: status ?? "approved",
      ...(due_date ? { due_date } : {}),
    })
    .select()
    .single();

  if (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }

  return Response.json(data, { status: 201 });
}

export async function DELETE(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id");

  if (!id) {
    return Response.json({ error: "Transaction ID required" }, { status: 400 });
  }

  const { error } = await supabase.from("transactions").delete().eq("id", id);

  if (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }

  return Response.json({ success: true });
}
