"use client";

import { useEffect, useRef, useState } from "react";

interface BudgetState {
  total_budget: number;
  ledger_balance: number;
  bank_balance: number;
  scheduled_gap: number;
  pending_gap: number;
  loans_issued: number;
  loan_obligations: number;
  discretionary_spent: number;
  discretionary_remaining: number;
}

interface ChatMessage {
  role: "user" | "assistant";
  content: string;
  transactionLogged?: boolean;
  isError?: boolean;
  retryText?: string;
}

interface ChatMessage {
  role: "user" | "assistant";
  content: string;
  transactionLogged?: boolean;
  isError?: boolean;
  retryText?: string;
}

function formatSAR(amount: number) {
  return amount.toLocaleString("ar-SA", {
    style: "currency",
    currency: "SAR",
    maximumFractionDigits: 0,
  });
}

function TypingIndicator() {
  return (
    <div className="flex items-end gap-2 mb-4">
      <div className="bg-white border border-gray-200 rounded-2xl rounded-br-sm px-4 py-3 shadow-sm">
        <div className="flex gap-1 items-center h-4">
          <span className="w-1.5 h-1.5 bg-gray-400 rounded-full animate-bounce [animation-delay:0ms]" />
          <span className="w-1.5 h-1.5 bg-gray-400 rounded-full animate-bounce [animation-delay:150ms]" />
          <span className="w-1.5 h-1.5 bg-gray-400 rounded-full animate-bounce [animation-delay:300ms]" />
        </div>
      </div>
    </div>
  );
}

function BudgetPanel({ budget }: { budget: BudgetState | null }) {
  if (!budget) {
    return (
      <div className="text-center text-gray-400 text-sm py-8">
        لا توجد دورة نشطة
      </div>
    );
  }

  const items = [
    { label: "الميزانية الكلية", value: budget.total_budget, color: "text-gray-900" },
    { label: "قروض ممنوحة", value: budget.loans_issued, color: "text-purple-600" },
    { label: "المصروف التقديري", value: budget.discretionary_spent, color: "text-blue-600" },
    {
      label: "المتبقي التقديري",
      value: budget.discretionary_remaining,
      color: budget.discretionary_remaining >= 0 ? "text-green-600" : "text-red-600",
    },
  ];

  return (
    <div className="space-y-3">
      {items.map((item) => (
        <div key={item.label} className="flex justify-between items-center">
          <span className="text-xs text-gray-500">{item.label}</span>
          <span className={`text-sm font-semibold ${item.color}`}>
            {formatSAR(item.value)}
          </span>
        </div>
      ))}
      <div className="mt-4 pt-3 border-t border-gray-100">
        <div className="flex justify-between text-xs text-gray-500 mb-1">
          <span>نسبة الاستهلاك</span>
          <span>
            {(budget.total_budget + budget.loans_issued) > 0
              ? Math.round(
                  (budget.discretionary_spent /
                    (budget.total_budget + budget.loans_issued)) *
                    100
                )
              : 0}
            %
          </span>
        </div>
        <div className="w-full bg-gray-100 rounded-full h-2">
          <div
            className="bg-blue-500 h-2 rounded-full transition-all duration-500"
            style={{
              width: `${Math.min(
                100,
                (budget.total_budget + budget.loans_issued) > 0
                  ? (budget.discretionary_spent /
                      (budget.total_budget + budget.loans_issued)) *
                      100
                  : 0
              )}%`,
            }}
          />
        </div>
      </div>
    </div>
  );
}

export default function HomePage() {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [typing, setTyping] = useState(false);
  const [budget, setBudget] = useState<BudgetState | null>(null);
  const [budgetLoading, setBudgetLoading] = useState(true);
  const [budgetError, setBudgetError] = useState("");
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  async function loadBudget() {
    setBudgetLoading(true);
    try {
      const cyclesRes = await fetch("/api/cycles");
      if (!cyclesRes.ok) {
        setBudgetError("تعذّر تحميل الميزانية");
        return;
      }
      const cyclesData = await cyclesRes.json();
      const cyclesArray = cyclesData.cycles || cyclesData;
      const active = cyclesArray.find((c: { status: string; id: string }) => c.status === "active");
      if (!active) {
        setBudgetError("لا توجد دورة نشطة");
        return;
      }
      const budgetRes = await fetch(`/api/cycles/${active.id}/reconciliation`);
      if (budgetRes.ok) {
        setBudget(await budgetRes.json());
        setBudgetError("");
      } else {
        setBudgetError("تعذّر تحميل الميزانية");
      }
    } catch {
      setBudgetError("تعذّر تحميل الميزانية");
    } finally {
      setBudgetLoading(false);
    }
  }

  useEffect(() => {
    loadBudget();
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, typing]);

  async function sendMessage() {
    const text = input.trim();
    if (!text || typing) return;
    setInput("");

    const userMsg: ChatMessage = { role: "user", content: text };
    const updated = [...messages, userMsg];
    setMessages(updated);
    setTyping(true);

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 90000); // 90s — Ollama needs time

    try {
      const res = await fetch("/api/ai/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: updated.map((m) => ({ role: m.role, content: m.content })),
        }),
        signal: controller.signal,
      });

      clearTimeout(timeout);
      const data = await res.json();

      if (res.ok) {
        const aiMsg: ChatMessage = {
          role: "assistant",
          content: data.message,
          transactionLogged: data.transactionLogged,
        };
        setMessages((prev) => [...prev, aiMsg]);
        if (data.transactionLogged) {
          await loadBudget();
        }
      } else {
        setMessages((prev) => [
          ...prev,
          {
            role: "assistant",
            content: `حدث خطأ: ${data.error ?? "يرجى المحاولة مجدداً"}`,
            isError: true,
            retryText: text,
          },
        ]);
      }
    } catch (err) {
      clearTimeout(timeout);
      const isTimeout = err instanceof Error && err.name === "AbortError";
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content: isTimeout
            ? "انتهت مهلة الاتصال. الخوادم مشغولة، يرجى المحاولة مجدداً."
            : "تعذّر الاتصال بالخادم. يرجى المحاولة مجدداً.",
          isError: true,
          retryText: text,
        },
      ]);
    } finally {
      setTyping(false);
    }
  }

  function handleRetry(retryText: string) {
    // Remove the error message and the user message that preceded it, restore text to input
    setMessages((prev) => prev.slice(0, -2));
    setInput(retryText);
    setTimeout(() => inputRef.current?.focus(), 50);
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  }

  return (
    <div className="flex h-screen overflow-hidden bg-gray-50">
      {/* Mobile overlay */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 bg-black/30 z-20 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Side Panel */}
      <aside
        className={`w-72 min-w-64 bg-white border-l border-gray-200 flex flex-col shadow-sm
          fixed lg:relative inset-y-0 right-0 z-30 lg:z-auto
          transition-transform duration-300
          ${sidebarOpen ? "translate-x-0" : "translate-x-full lg:translate-x-0"}`}
      >
        <div className="p-5 border-b border-gray-100 flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-gray-900">الميزانية</h2>
            <p className="text-xs text-gray-400 mt-0.5">الدورة النشطة</p>
          </div>
          <button
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden text-gray-400 hover:text-gray-600 w-7 h-7 flex items-center justify-center rounded-lg hover:bg-gray-100 transition-colors"
            aria-label="إغلاق"
          >
            ✕
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-5">
          {budgetLoading ? (
            <div className="space-y-3 animate-pulse">
              {Array.from({ length: 5 }).map((_, i) => (
                <div key={i} className="flex justify-between items-center">
                  <div className="h-3 w-20 bg-gray-200 rounded" />
                  <div className="h-4 w-16 bg-gray-200 rounded" />
                </div>
              ))}
              <div className="mt-4 pt-3 border-t border-gray-100">
                <div className="h-3 w-full bg-gray-200 rounded-full" />
              </div>
            </div>
          ) : budgetError ? (
            <p className="text-sm text-gray-400 text-center py-4">{budgetError}</p>
          ) : (
            <BudgetPanel budget={budget} />
          )}
        </div>
        <div className="p-5 border-t border-gray-100 space-y-1">
          <a
            href="/ledger"
            className="block w-full text-center text-xs text-blue-600 hover:text-blue-800 py-1.5 rounded-lg hover:bg-blue-50 transition-colors"
          >
            السجل المالي
          </a>
          <a
            href="/reconciliation"
            className="block w-full text-center text-xs text-gray-500 hover:text-gray-700 py-1.5 rounded-lg hover:bg-gray-100 transition-colors"
          >
            التسوية البنكية
          </a>
          <a
            href="/cycles"
            className="block w-full text-center text-xs text-gray-500 hover:text-gray-700 py-1.5 rounded-lg hover:bg-gray-100 transition-colors"
          >
            إدارة الدورات
          </a>
          <div className="pt-2 border-t border-gray-100">
            <button
              onClick={async () => {
                await fetch("/api/auth/logout", { method: "POST" });
                window.location.href = "/login";
              }}
              className="block w-full text-center text-xs text-red-500 hover:text-red-700 py-1.5 rounded-lg hover:bg-red-50 transition-colors"
            >
              تسجيل الخروج
            </button>
          </div>
        </div>
      </aside>

      {/* Chat Area */}
      <main className="flex flex-col flex-1 min-w-0">
        {/* Header */}
        <header className="bg-white border-b border-gray-200 px-6 py-4 shadow-sm flex-shrink-0 flex items-center justify-between">
          <div>
            <h1 className="text-lg font-bold text-gray-900">المستشار المالي</h1>
            <p className="text-xs text-gray-400">خبير محاسبي للديوانية</p>
          </div>
          {/* Budget toggle — mobile only */}
          <button
            onClick={() => setSidebarOpen(true)}
            className="lg:hidden text-sm text-gray-600 border border-gray-200 px-3 py-1.5 rounded-lg hover:bg-gray-50 transition-colors flex items-center gap-1.5"
          >
            <span>📊</span>
            <span className="text-xs">الميزانية</span>
          </button>
        </header>

        {/* Messages */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-4">
          {messages.length === 0 && (
            <div className="flex flex-col items-center justify-center h-full text-center gap-3">
              <div className="w-14 h-14 rounded-full bg-blue-50 flex items-center justify-center text-2xl">
                💬
              </div>
              <p className="text-gray-500 text-sm max-w-xs">
                أهلاً! أنا مستشارك المالي للديوانية. اسألني عن الميزانية أو اطلب مني تسجيل مصروف.
              </p>
            </div>
          )}

          {messages.map((msg, i) => (
            <div
              key={i}
              className={`flex mb-4 ${msg.role === "user" ? "justify-start" : "justify-end"}`}
            >
              <div
                className={`max-w-[85%] sm:max-w-[75%] ${
                  msg.role === "user"
                    ? "bg-blue-600 text-white rounded-2xl rounded-bl-sm"
                    : msg.isError
                    ? "bg-red-50 border border-red-200 text-red-800 rounded-2xl rounded-br-sm shadow-sm"
                    : "bg-white border border-gray-200 text-gray-800 rounded-2xl rounded-br-sm shadow-sm"
                } px-4 py-3`}
              >
                <p className="text-sm leading-relaxed whitespace-pre-wrap">{msg.content}</p>
                {msg.transactionLogged && (
                  <div className="mt-2 flex items-center gap-1">
                    <span className="text-xs bg-green-100 text-green-700 px-2 py-0.5 rounded-full font-medium">
                      تم التسجيل في السجل ✓
                    </span>
                  </div>
                )}
                {msg.isError && msg.retryText && (
                  <button
                    onClick={() => handleRetry(msg.retryText!)}
                    className="mt-2 text-xs text-red-700 hover:text-red-900 underline block"
                  >
                    إعادة المحاولة
                  </button>
                )}
              </div>
            </div>
          ))}

          {typing && (
            <div className="flex justify-end mb-4">
              <TypingIndicator />
            </div>
          )}

          <div ref={bottomRef} />
        </div>

        {/* Input */}
        <div className="bg-white border-t border-gray-200 px-4 sm:px-6 py-4 flex-shrink-0">
          <div className="flex gap-3 items-end">
            <textarea
              ref={inputRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="اكتب رسالتك هنا..."
              rows={1}
              disabled={typing}
              className="flex-1 resize-none border border-gray-300 rounded-xl px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 bg-gray-50 disabled:opacity-50 max-h-32 overflow-y-auto leading-relaxed"
              style={{ direction: "rtl" }}
            />
            <button
              onClick={sendMessage}
              disabled={!input.trim() || typing}
              className="bg-blue-600 text-white px-4 sm:px-5 py-3 rounded-xl hover:bg-blue-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed text-sm font-medium flex-shrink-0"
            >
              إرسال
            </button>
          </div>
          <p className="text-xs text-gray-400 mt-2 text-center">
            اضغط Enter للإرسال، أو Shift+Enter لسطر جديد
          </p>
        </div>
      </main>
    </div>
  );
}
