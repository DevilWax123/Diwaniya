import { NextRequest } from "next/server";
import { qwenChat, OpenRouterMessage } from "@/lib/openrouter";
import { buildAIContext, buildSystemPrompt } from "@/lib/ai-context";
import { getActiveCycle } from "@/lib/cycles";
import { supabase } from "@/lib/supabase";

interface ChatMessage {
  role: "user" | "assistant";
  content: string;
  reasoning_details?: Array<{
    type: "thinking" | "redacted_thinking";
    thinking?: string;
    data?: string;
  }>;
}

// Extract and parse the log_transaction JSON block from the AI reply
function extractLogTransaction(
  text: string
): { json: Record<string, unknown>; stripped: string } | null {
  console.log("Extracting from:", text);

  // Try multiple patterns to find JSON
  const patterns = [
    /\{"action"\s*:\s*"log_transaction"[\s\S]*?\}/g,
    /\{[^{}]*"action"\s*:\s*"log_transaction"[^}]*\}/g,
  ];

  for (const pattern of patterns) {
    const matches = text.match(pattern);
    if (matches) {
      for (const match of matches) {
        try {
          const json = JSON.parse(match);
          if (json.action === "log_transaction") {
            const stripped = text.replace(match, "").trimEnd();
            console.log("Extracted JSON:", json);
            return { json, stripped };
          }
        } catch {
          continue;
        }
      }
    }
  }
  return null;
}

// Extract and parse the delete_transaction JSON block
function extractDeleteTransaction(
  text: string
): { transaction_id: string; stripped: string } | null {
  const match = text.match(/\{"action"\s*:\s*"delete_transaction"[\s\S]*?\}/);
  if (!match) return null;
  try {
    const json = JSON.parse(match[0]);
    if (json.action !== "delete_transaction") return null;
    if (!json.transaction_id) return null;
    const stripped = text.replace(match[0], "").trimEnd();
    return { transaction_id: json.transaction_id as string, stripped };
  } catch {
    return null;
  }
}

export async function POST(req: NextRequest) {
  const body = await req.json();
  const { messages }: { messages: ChatMessage[] } = body;

  if (!Array.isArray(messages) || messages.length === 0) {
    return Response.json({ error: "messages array required" }, { status: 400 });
  }

  // Build context from active cycle
  const context = await buildAIContext();
  const systemPrompt = buildSystemPrompt(context);

  // Build messages array with reasoning_details preserved
  const chatMessages: OpenRouterMessage[] = [
    { role: "system", content: systemPrompt },
    ...messages.map((m) => ({
      role: m.role as "user" | "assistant",
      content: m.content,
      ...(m.reasoning_details && { reasoning_details: m.reasoning_details }),
    })),
  ];

  let reply: string;
  let reasoningDetails: ChatMessage["reasoning_details"];

  try {
    const response = await qwenChat({
      messages: chatMessages,
      temperature: 0.7,
      enableReasoning: true,
    });

    reply = response.content;
    reasoningDetails = response.reasoning_details;

    console.log("Qwen3.6 Plus reply:", reply);
    if (reasoningDetails) {
      console.log("Reasoning details:", reasoningDetails);
    }
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "AI chat error";
    return Response.json({ error: message }, { status: 502 });
  }

  // Detect and process delete_transaction block
  const extractedDelete = extractDeleteTransaction(reply);
  let transactionDeleted = false;

  if (extractedDelete) {
    const { transaction_id, stripped } = extractedDelete;
    reply = stripped;

    const activeCycle = await getActiveCycle();
    if (activeCycle) {
      // Look up transaction by prefix (first 8 chars of ID)
      const { data: tx, error: txError } = await supabase
        .from("transactions")
        .select("id")
        .eq("cycle_id", activeCycle.id)
        .like("id", `${transaction_id}%`)
        .single();

      if (!txError && tx) {
        const { error } = await supabase
          .from("transactions")
          .delete()
          .eq("id", tx.id);
        if (!error) transactionDeleted = true;
      }
    }
  }

  // Detect and process log_transaction block
  const extracted = extractLogTransaction(reply);
  let transactionLogged = false;

  if (extracted) {
    const { json, stripped } = extracted;
    reply = stripped;

    const activeCycle = await getActiveCycle();
    if (!activeCycle) {
      reply += "\n\n⚠️ لا توجد دورة نشطة لتسجيل المعاملة.";
    } else {
      const today = new Date().toISOString().slice(0, 10);
      const { error } = await supabase.from("transactions").insert({
        cycle_id: activeCycle.id,
        date: (json.date as string) || today,
        item_name: json.item_name as string,
        amount_sar: Number(json.amount_sar),
        category: json.category as string,
        type: json.type as string,
        status: "approved",
      });
      if (!error) transactionLogged = true;
    }
  }

  return Response.json({
    message: reply,
    reasoningDetails,
    transactionLogged,
    transactionDeleted,
  });
}
