import { getBudgetState } from "@/lib/cycles";

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const budget = await getBudgetState(id);

  if (!budget) {
    return Response.json({ error: "Cycle not found" }, { status: 404 });
  }

  return Response.json(budget);
}
