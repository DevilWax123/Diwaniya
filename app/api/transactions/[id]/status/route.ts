import { NextRequest } from "next/server";
import { supabase } from "@/lib/supabase";

const VALID_TRANSITIONS: Record<string, string> = {
  approved: "pending_withdrawal",
  pending_withdrawal: "withdrawn",
};

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const body = await req.json();
  const { status: newStatus } = body;

  const { data: tx, error: fetchError } = await supabase
    .from("transactions")
    .select("status")
    .eq("id", id)
    .single();

  if (fetchError || !tx) {
    return Response.json({ error: "Transaction not found" }, { status: 404 });
  }

  const expectedNext = VALID_TRANSITIONS[tx.status];
  if (!expectedNext || newStatus !== expectedNext) {
    return Response.json(
      { error: `انتقال غير صالح من ${tx.status} إلى ${newStatus}` },
      { status: 400 }
    );
  }

  const { data, error } = await supabase
    .from("transactions")
    .update({ status: newStatus })
    .eq("id", id)
    .select()
    .single();

  if (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }

  return Response.json(data);
}
