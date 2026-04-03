"use client";

import { useEffect, useState } from "react";

async function handleLogout() {
  await fetch("/api/auth/logout", { method: "POST" });
  window.location.href = "/login";
}

interface Cycle {
  id: string;
  start_date: string;
  end_date: string;
  status: "active" | "closed";
}

interface PendingTransaction {
  id: string;
  date: string;
  item_name: string;
  amount_sar: number;
  category: string;
  type: string;
  status: string;
  due_date?: string | null;
}

interface ReconciliationData {
  ledger_balance: number;
  bank_balance: number;
  scheduled_gap: number;
  pending_gap: number;
  pending_transactions: PendingTransaction[];
  all_transactions: PendingTransaction[];
}

function formatSAR(amount: number) {
  return amount.toLocaleString("ar-SA", {
    style: "currency",
    currency: "SAR",
    maximumFractionDigits: 0,
  });
}

function formatDate(dateStr: string) {
  return new Date(dateStr).toLocaleDateString("ar-SA", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

const CATEGORY_LABELS: Record<string, string> = {
  asset: "أصول",
  loan_repayment: "سداد قرض",
  loan_issued: "قرض ممنوح",
  recurring: "متكرر",
};

// Categories available for new transactions (no recurring)
const ADD_CATEGORIES = [
  { value: "asset", label: "أصول" },
  { value: "loan_repayment", label: "سداد قرض" },
  { value: "loan_issued", label: "قرض ممنوح" },
];

function dueDateStatus(dueDateStr: string | null | undefined): "overdue" | "today" | "upcoming" | "none" {
  if (!dueDateStr) return "none";
  const due = new Date(dueDateStr);
  const today = new Date();
  due.setHours(0, 0, 0, 0);
  today.setHours(0, 0, 0, 0);
  if (due < today) return "overdue";
  if (due.getTime() === today.getTime()) return "today";
  return "upcoming";
}

const DUE_BADGE: Record<string, string> = {
  overdue: "bg-red-100 text-red-700",
  today: "bg-amber-100 text-amber-700",
  upcoming: "bg-blue-50 text-blue-600",
  none: "bg-gray-100 text-gray-400",
};

const DUE_LABEL: Record<string, string> = {
  overdue: "متأخر",
  today: "اليوم",
  upcoming: "",
  none: "—",
};

function getTxStatusLabel(status: string, category: string): string {
  if (category === "loan_issued") return "تم الاستلام";
  if (category === "loan_repayment") return "تم التسديد";
  if (status === "approved") return "معتمد";
  if (status === "pending_withdrawal") return "معلق";
  if (status === "withdrawn") return "مسحوب";
  return status;
}

function getTxStatusBadge(status: string, category: string): string {
  if (category === "loan_issued") return "bg-purple-100 text-purple-700";
  if (category === "loan_repayment") return "bg-teal-100 text-teal-700";
  if (status === "approved") return "bg-green-100 text-green-700";
  if (status === "pending_withdrawal") return "bg-yellow-100 text-yellow-700";
  if (status === "withdrawn") return "bg-gray-100 text-gray-500";
  return "bg-gray-100 text-gray-500";
}

export default function ReconciliationPage() {
  const [cycles, setCycles] = useState<Cycle[]>([]);
  const [selectedCycle, setSelectedCycle] = useState("");
  const [data, setData] = useState<ReconciliationData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [confirming, setConfirming] = useState<string | null>(null);

  // Edit transaction
  const [editingTx, setEditingTx] = useState<string | null>(null);
  const [editCategory, setEditCategory] = useState("");
  const [editAmount, setEditAmount] = useState(0);
  const [editDueDate, setEditDueDate] = useState("");

  // Add transaction form
  const [showAddForm, setShowAddForm] = useState(false);
  const [txMode, setTxMode] = useState<"pending" | "approved">("pending");
  const [newTx, setNewTx] = useState({
    date: new Date().toISOString().split("T")[0],
    item_name: "",
    amount_sar: "",
    category: "asset",
    due_date: "",
  });
  const [addingTx, setAddingTx] = useState(false);
  const [addError, setAddError] = useState("");

  async function loadCycles() {
    try {
      const res = await fetch("/api/cycles");
      if (!res.headers.get("content-type")?.includes("application/json")) {
        setError("خطأ في الخادم");
        setLoading(false);
        return;
      }
      const json = await res.json();
      if (res.ok) {
        const cyclesArray = json.cycles || json;
        setCycles(cyclesArray);
        const active = cyclesArray.find((c: Cycle) => c.status === "active");
        const defaultId = active?.id ?? cyclesArray[0]?.id ?? "";
        setSelectedCycle(defaultId);
        if (!defaultId) setLoading(false);
      } else {
        setError("خطأ في تحميل الدورات");
        setLoading(false);
      }
    } catch {
      setError("تعذّر الاتصال بالخادم");
      setLoading(false);
    }
  }

  async function loadReconciliation(cycleId: string) {
    if (!cycleId) return;
    setLoading(true);
    setError("");
    try {
      const res = await fetch(`/api/reconciliation/${cycleId}`);
      if (!res.headers.get("content-type")?.includes("application/json")) {
        setError("خطأ في الخادم");
        setLoading(false);
        return;
      }
      const json = await res.json();
      if (res.ok) {
        setData(json);
      } else {
        setError(json.error ?? "خطأ في التسوية");
      }
    } catch {
      setError("تعذّر الاتصال بالخادم");
    }
    setLoading(false);
  }

  useEffect(() => {
    loadCycles();
  }, []);

  useEffect(() => {
    if (selectedCycle) loadReconciliation(selectedCycle);
  }, [selectedCycle]);

  async function handleConfirmWithdrawal(txId: string) {
    setConfirming(txId);
    try {
      const res = await fetch(`/api/transactions/${txId}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "withdrawn" }),
      });
      if (res.ok) await loadReconciliation(selectedCycle);
    } finally {
      setConfirming(null);
    }
  }

  function startEditTx(tx: PendingTransaction) {
    setEditingTx(tx.id);
    setEditCategory(tx.category);
    setEditAmount(tx.amount_sar);
    setEditDueDate(tx.due_date ?? "");
  }

  async function saveEditTx(tx: PendingTransaction) {
    const res = await fetch(`/api/transactions/${tx.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        category: editCategory,
        amount_sar: editAmount,
        ...(editDueDate ? { due_date: editDueDate } : {}),
      }),
    });
    if (res.ok) {
      setEditingTx(null);
      await loadReconciliation(selectedCycle);
    }
  }

  async function addTransaction() {
    setAddError("");
    const isPending = txMode === "pending";

    if (!newTx.item_name || !newTx.amount_sar || !selectedCycle) {
      setAddError("يرجى تعبئة جميع الحقول المطلوبة");
      return;
    }
    if (isPending && !newTx.due_date) {
      setAddError("يرجى تحديد تاريخ السحب للمبلغ المعلق");
      return;
    }

    // Validate against ledger balance
    const amount = Number(newTx.amount_sar);
    if (data && data.ledger_balance <= 0) {
      setAddError("رصيد السجل صفر — لا يمكن إضافة عمليات جديدة");
      return;
    }
    if (data && amount > data.ledger_balance) {
      setAddError(
        `المبلغ (${formatSAR(amount)}) يتجاوز رصيد السجل المتاح (${formatSAR(data.ledger_balance)})`
      );
      return;
    }

    setAddingTx(true);
    try {
      const res = await fetch("/api/transactions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          cycle_id: selectedCycle,
          date: newTx.date,
          item_name: newTx.item_name,
          amount_sar: amount,
          category: newTx.category,
          type: "discretionary",
          status: isPending ? "pending_withdrawal" : "approved",
          ...(isPending && newTx.due_date ? { due_date: newTx.due_date } : {}),
        }),
      });
      if (res.ok) {
        setShowAddForm(false);
        setNewTx({
          date: new Date().toISOString().split("T")[0],
          item_name: "",
          amount_sar: "",
          category: "asset",
          due_date: "",
        });
        await loadReconciliation(selectedCycle);
      } else {
        const d = await res.json();
        setAddError(d.error ?? "فشل الإضافة");
      }
    } catch {
      setAddError("تعذّر الاتصال بالخادم");
    }
    setAddingTx(false);
  }

  async function deleteTx(txId: string) {
    if (!confirm("هل أنت متأكد من حذف هذه المعاملة؟")) return;
    try {
      const res = await fetch(`/api/transactions/${txId}`, { method: "DELETE" });
      if (res.ok) await loadReconciliation(selectedCycle);
    } catch {
      // ignore
    }
  }

  const selectedCycleObj = cycles.find((c) => c.id === selectedCycle);

  return (
    <>
      {/* Top nav */}
      <nav className="bg-white border-b border-gray-200 px-4 sm:px-6 py-3 flex items-center justify-between">
        <a
          href="/"
          className="text-sm text-blue-600 hover:text-blue-800 flex items-center gap-1 transition-colors"
        >
          {"←"} المستشار المالي
        </a>
        <button
          onClick={handleLogout}
          className="text-xs text-gray-500 hover:text-red-600 px-3 py-1.5 rounded-lg hover:bg-red-50 transition-colors"
        >
          خروج
        </button>
      </nav>

      <main className="min-h-screen bg-gray-50 p-4 sm:p-6">
        <div className="max-w-5xl mx-auto">

          {/* Header */}
          <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
            <div>
              <h1 className="text-2xl font-bold text-gray-900">التسوية البنكية</h1>
              {selectedCycleObj && (
                <p className="text-sm text-gray-500 mt-0.5">
                  {selectedCycleObj.status === "active" ? "الدورة النشطة" : "دورة مغلقة"}
                </p>
              )}
            </div>
            <div className="flex gap-2 items-center">
              <button
                onClick={() => { setShowAddForm(!showAddForm); setAddError(""); setTxMode("pending"); }}
                className="bg-blue-600 text-white px-3 py-2 rounded-lg hover:bg-blue-700 text-sm font-medium"
              >
                {showAddForm ? "إلغاء" : "+ إضافة عملية"}
              </button>
              <select
                value={selectedCycle}
                onChange={(e) => setSelectedCycle(e.target.value)}
                className="border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
              >
                {cycles.map((c) => (
                  <option key={c.id} value={c.id}>
                    {new Date(c.start_date).toLocaleDateString("ar-SA", { year: "numeric", month: "short" })}
                    {" — "}
                    {new Date(c.end_date).toLocaleDateString("ar-SA", { month: "short", year: "numeric" })}
                    {c.status === "active" ? " (نشطة)" : ""}
                  </option>
                ))}
                {cycles.length === 0 && <option value="">لا توجد دورات</option>}
              </select>
            </div>
          </div>

          {/* Add Transaction Form */}
          {showAddForm && (
            <div className="bg-white rounded-xl border border-blue-200 p-5 mb-6 shadow-sm">
              <h3 className="font-semibold text-gray-900 mb-4">إضافة عملية</h3>

              {/* Mode toggle */}
              <div className="flex gap-2 mb-5 p-1 bg-gray-100 rounded-lg w-fit">
                <button
                  onClick={() => { setTxMode("pending"); setAddError(""); }}
                  className={`px-4 py-1.5 rounded-md text-sm font-medium transition-colors ${
                    txMode === "pending"
                      ? "bg-white text-blue-700 shadow-sm"
                      : "text-gray-500 hover:text-gray-700"
                  }`}
                >
                  مبلغ معلق
                </button>
                <button
                  onClick={() => { setTxMode("approved"); setAddError(""); }}
                  className={`px-4 py-1.5 rounded-md text-sm font-medium transition-colors ${
                    txMode === "approved"
                      ? "bg-white text-gray-800 shadow-sm"
                      : "text-gray-500 hover:text-gray-700"
                  }`}
                >
                  معتمد
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs text-gray-500 mb-1">البند *</label>
                  <input
                    type="text"
                    placeholder="اسم البند"
                    value={newTx.item_name}
                    onChange={(e) => setNewTx({ ...newTx, item_name: e.target.value })}
                    className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-xs text-gray-500 mb-1">المبلغ (ريال) *</label>
                  <input
                    type="number"
                    placeholder="0"
                    min="1"
                    value={newTx.amount_sar}
                    onChange={(e) => setNewTx({ ...newTx, amount_sar: e.target.value })}
                    className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-xs text-gray-500 mb-1">الفئة *</label>
                  <select
                    value={newTx.category}
                    onChange={(e) => setNewTx({ ...newTx, category: e.target.value })}
                    className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
                  >
                    {ADD_CATEGORIES.map((c) => (
                      <option key={c.value} value={c.value}>{c.label}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-gray-500 mb-1">
                    {txMode === "pending" ? "تاريخ السحب المتوقع *" : "التاريخ"}
                  </label>
                  <input
                    type="date"
                    value={txMode === "pending" ? newTx.due_date : newTx.date}
                    onChange={(e) =>
                      txMode === "pending"
                        ? setNewTx({ ...newTx, due_date: e.target.value })
                        : setNewTx({ ...newTx, date: e.target.value })
                    }
                    className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>

              {/* Mode description */}
              <p className="text-xs mt-3 px-1">
                {txMode === "pending" ? (
                  <span className="text-blue-600">
                    ✦ ينخصم من رصيد السجل فوراً — يظهر في المبالغ المعلقة بانتظار تأكيد السحب
                  </span>
                ) : (
                  <span className="text-gray-500">
                    ✦ ينخصم من رصيد السجل فوراً — يظهر في السجل المالي كمعاملة معتمدة
                  </span>
                )}
              </p>

              {data && (
                <p className="text-xs text-gray-400 mt-1 px-1">
                  رصيد السجل المتاح:{" "}
                  <span className={`font-semibold ${data.ledger_balance > 0 ? "text-green-600" : "text-red-600"}`}>
                    {formatSAR(data.ledger_balance)}
                  </span>
                </p>
              )}

              {addError && (
                <p className="text-red-600 text-sm mt-2">{addError}</p>
              )}

              <div className="flex justify-end gap-3 mt-4">
                <button
                  onClick={() => { setShowAddForm(false); setAddError(""); }}
                  className="px-4 py-2 text-sm text-gray-600 bg-gray-100 rounded-lg hover:bg-gray-200"
                >
                  إلغاء
                </button>
                <button
                  onClick={addTransaction}
                  disabled={
                    addingTx ||
                    !newTx.item_name ||
                    !newTx.amount_sar ||
                    (txMode === "pending" && !newTx.due_date)
                  }
                  className="px-4 py-2 text-sm text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-50"
                >
                  {addingTx ? "جاري الإضافة..." : "إضافة"}
                </button>
              </div>
            </div>
          )}

          {loading ? (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
                {Array.from({ length: 3 }).map((_, i) => (
                  <div key={i} className="bg-white rounded-xl border border-gray-200 shadow-sm p-5">
                    <div className="h-3 w-24 bg-gray-200 rounded animate-pulse mb-3" />
                    <div className="h-7 w-32 bg-gray-200 rounded animate-pulse mb-2" />
                    <div className="h-3 w-28 bg-gray-200 rounded animate-pulse" />
                  </div>
                ))}
              </div>
              <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
                <div className="px-5 py-4 border-b border-gray-100">
                  <div className="h-4 w-32 bg-gray-200 rounded animate-pulse" />
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <tbody>
                      {Array.from({ length: 4 }).map((_, i) => (
                        <tr key={i} className="border-b border-gray-50">
                          <td className="py-3 px-4"><div className="h-4 w-28 bg-gray-200 rounded animate-pulse" /></td>
                          <td className="py-3 px-4"><div className="h-4 w-20 bg-gray-200 rounded animate-pulse" /></td>
                          <td className="py-3 px-4"><div className="h-4 w-16 bg-gray-200 rounded animate-pulse" /></td>
                          <td className="py-3 px-4"><div className="h-5 w-16 bg-gray-200 rounded-full animate-pulse" /></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          ) : error ? (
            <div className="text-center text-red-500 py-16">{error}</div>
          ) : data ? (
            <>
              {/* Balance Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
                <div className="bg-blue-50/40 rounded-xl border border-blue-200 shadow-sm p-5">
                  <p className="text-xs text-gray-500 mb-1">المستقبلي</p>
                  <p className="text-2xl font-bold text-blue-600">
                    {formatSAR(data.scheduled_gap)}
                  </p>
                  <p className="text-xs text-gray-400 mt-1">معلق بتاريخ مستقبل</p>
                </div>

                <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-5">
                  <p className="text-xs text-gray-500 mb-1">رصيد السجل</p>
                  <p className={`text-2xl font-bold ${data.ledger_balance >= 0 ? "text-gray-900" : "text-red-600"}`}>
                    {formatSAR(data.ledger_balance)}
                  </p>
                  <p className="text-xs text-gray-400 mt-1">بعد خصم جميع الالتزامات</p>
                </div>

                <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-5">
                  <p className="text-xs text-gray-500 mb-1">الرصيد الفعلي في البنك</p>
                  <p className={`text-2xl font-bold ${data.bank_balance >= 0 ? "text-blue-600" : "text-red-600"}`}>
                    {formatSAR(data.bank_balance)}
                  </p>
                  <p className="text-xs text-gray-400 mt-1">بعد المسحوبات والمبالغ المستحقة</p>
                </div>
              </div>

              {/* Loans Summary */}
              {(() => {
                const loansIssued = data.all_transactions
                  .filter((t) => t.category === "loan_issued")
                  .reduce((s, t) => s + t.amount_sar, 0);
                const loansRepaid = data.all_transactions
                  .filter((t) => t.category === "loan_repayment")
                  .reduce((s, t) => s + t.amount_sar, 0);
                const netLoans = loansIssued - loansRepaid;
                if (loansIssued === 0 && loansRepaid === 0) return null;
                return (
                  <div className="bg-white rounded-xl border border-purple-100 shadow-sm p-5 mb-6">
                    <h3 className="text-sm font-semibold text-gray-700 mb-4">ملخص القروض</h3>
                    <div className="grid grid-cols-3 gap-4">
                      <div>
                        <p className="text-xs text-gray-500 mb-1">إجمالي القروض الممنوحة</p>
                        <p className="text-xl font-bold text-purple-700">{formatSAR(loansIssued)}</p>
                      </div>
                      <div>
                        <p className="text-xs text-gray-500 mb-1">إجمالي المسدد</p>
                        <p className="text-xl font-bold text-teal-700">{formatSAR(loansRepaid)}</p>
                      </div>
                      <div>
                        <p className="text-xs text-gray-500 mb-1">القروض القائمة</p>
                        <p className={`text-xl font-bold ${netLoans > 0 ? "text-orange-600" : "text-green-600"}`}>
                          {formatSAR(netLoans)}
                        </p>
                      </div>
                    </div>
                  </div>
                );
              })()}

              {/* Pending Transactions Table */}
              <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden mb-6">
                <div className="px-5 py-4 border-b border-gray-100 flex items-center justify-between">
                  <h2 className="text-base font-semibold text-gray-900">المبالغ المعلقة</h2>
                  <span className="text-xs text-gray-400">{data.pending_transactions.length} بند</span>
                </div>

                {data.pending_transactions.length === 0 ? (
                  <div className="text-center text-gray-400 py-12 text-sm">
                    لا توجد مبالغ معلقة — السجل والبنك متطابقان ✓
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b border-gray-100 bg-gray-50">
                          <th className="text-right py-3 px-4 font-medium text-gray-600">البند</th>
                          <th className="text-right py-3 px-4 font-medium text-gray-600">الفئة</th>
                          <th className="text-right py-3 px-4 font-medium text-gray-600">المبلغ</th>
                          <th className="text-right py-3 px-4 font-medium text-gray-600">تاريخ السحب</th>
                          <th className="text-right py-3 px-4 font-medium text-gray-600">الحالة</th>
                          <th className="py-3 px-4" />
                        </tr>
                      </thead>
                      <tbody>
                        {data.pending_transactions.map((tx) => {
                          const ds = dueDateStatus(tx.due_date);
                          return (
                            <tr
                              key={tx.id}
                              className={`border-b border-gray-50 transition-colors ${
                                ds === "overdue"
                                  ? "bg-red-50/30 hover:bg-red-50"
                                  : ds === "today"
                                  ? "bg-amber-50/30 hover:bg-amber-50"
                                  : "hover:bg-gray-50/50"
                              }`}
                            >
                              <td className="py-3 px-4 text-gray-900 font-medium">{tx.item_name}</td>
                              <td className="py-3 px-4 text-gray-500">
                                {CATEGORY_LABELS[tx.category] ?? tx.category}
                              </td>
                              <td className="py-3 px-4 text-gray-900 font-semibold whitespace-nowrap">
                                {formatSAR(tx.amount_sar)}
                              </td>
                              <td className="py-3 px-4 text-gray-600 whitespace-nowrap">
                                {tx.due_date ? formatDate(tx.due_date) : "—"}
                              </td>
                              <td className="py-3 px-4 whitespace-nowrap">
                                {ds !== "none" && (
                                  <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${DUE_BADGE[ds]}`}>
                                    {DUE_LABEL[ds] || formatDate(tx.due_date!)}
                                  </span>
                                )}
                              </td>
                              <td className="py-3 px-4">
                                <button
                                  onClick={() => handleConfirmWithdrawal(tx.id)}
                                  disabled={confirming === tx.id}
                                  className="text-xs text-blue-600 hover:text-blue-800 hover:bg-blue-50 px-2.5 py-1 rounded-lg transition-colors disabled:opacity-50 whitespace-nowrap"
                                >
                                  {confirming === tx.id ? "..." : "تأكيد السحب"}
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                      {data.pending_transactions.length > 0 && (
                        <tfoot>
                          <tr className="border-t-2 border-gray-200 bg-gray-50">
                            <td colSpan={2} className="py-3 px-4 text-sm font-semibold text-gray-700">
                              المجموع المعلق
                            </td>
                            <td className="py-3 px-4 text-sm font-bold text-orange-600 whitespace-nowrap">
                              {formatSAR(data.pending_gap)}
                            </td>
                            <td colSpan={3} />
                          </tr>
                        </tfoot>
                      )}
                    </table>
                  </div>
                )}
              </div>

              {/* All Transactions */}
              {data.all_transactions.length > 0 && (
                <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
                  <div className="px-5 py-4 border-b border-gray-100 flex items-center justify-between">
                    <h2 className="text-base font-semibold text-gray-900">جميع المعاملات</h2>
                    <span className="text-xs text-gray-400">{data.all_transactions.length} بند</span>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b border-gray-100 bg-gray-50">
                          <th className="text-right py-3 px-4 font-medium text-gray-600">التاريخ</th>
                          <th className="text-right py-3 px-4 font-medium text-gray-600">البند</th>
                          <th className="text-right py-3 px-4 font-medium text-gray-600">الفئة</th>
                          <th className="text-right py-3 px-4 font-medium text-gray-600">المبلغ</th>
                          <th className="text-right py-3 px-4 font-medium text-gray-600">تاريخ السحب</th>
                          <th className="text-right py-3 px-4 font-medium text-gray-600">الحالة</th>
                          <th className="py-3 px-4" />
                        </tr>
                      </thead>
                      <tbody>
                        {data.all_transactions.map((tx) => (
                          <tr key={tx.id} className="border-b border-gray-50 hover:bg-gray-50/50">
                            <td className="py-3 px-4 text-gray-600 whitespace-nowrap">
                              {formatDate(tx.date)}
                            </td>
                            <td className="py-3 px-4 text-gray-900 font-medium">{tx.item_name}</td>
                            <td className="py-3 px-4 text-gray-500">
                              {editingTx === tx.id ? (
                                <select
                                  value={editCategory}
                                  onChange={(e) => setEditCategory(e.target.value)}
                                  className="border border-gray-300 rounded px-2 py-1 text-xs"
                                >
                                  {ADD_CATEGORIES.map((c) => (
                                    <option key={c.value} value={c.value}>{c.label}</option>
                                  ))}
                                </select>
                              ) : (
                                CATEGORY_LABELS[tx.category] ?? tx.category
                              )}
                            </td>
                            <td className="py-3 px-4 text-gray-900 font-semibold whitespace-nowrap">
                              {editingTx === tx.id ? (
                                <input
                                  type="number"
                                  value={editAmount}
                                  onChange={(e) => setEditAmount(Number(e.target.value))}
                                  className="border border-gray-300 rounded px-2 py-1 text-xs w-24"
                                />
                              ) : (
                                formatSAR(tx.amount_sar)
                              )}
                            </td>
                            <td className="py-3 px-4 text-gray-600 whitespace-nowrap">
                              {editingTx === tx.id ? (
                                <input
                                  type="date"
                                  value={editDueDate}
                                  onChange={(e) => setEditDueDate(e.target.value)}
                                  className="border border-gray-300 rounded px-2 py-1 text-xs"
                                />
                              ) : (
                                tx.due_date ? formatDate(tx.due_date) : "—"
                              )}
                            </td>
                            <td className="py-3 px-4">
                              <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${getTxStatusBadge(tx.status, tx.category)}`}>
                                {getTxStatusLabel(tx.status, tx.category)}
                              </span>
                            </td>
                            <td className="py-3 px-4">
                              {editingTx === tx.id ? (
                                <div className="flex gap-1">
                                  <button
                                    onClick={() => saveEditTx(tx)}
                                    className="text-xs text-green-600 hover:bg-green-50 px-2 py-1 rounded"
                                  >
                                    حفظ
                                  </button>
                                  <button
                                    onClick={() => setEditingTx(null)}
                                    className="text-xs text-gray-500 hover:bg-gray-100 px-2 py-1 rounded"
                                  >
                                    إلغاء
                                  </button>
                                </div>
                              ) : (
                                <div className="flex gap-1">
                                  <button
                                    onClick={() => startEditTx(tx)}
                                    className="text-xs text-blue-600 hover:bg-blue-50 px-2 py-1 rounded"
                                  >
                                    تعديل
                                  </button>
                                  <button
                                    onClick={() => deleteTx(tx.id)}
                                    className="text-xs text-red-600 hover:bg-red-50 px-2 py-1 rounded"
                                  >
                                    حذف
                                  </button>
                                </div>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </>
          ) : null}
        </div>
      </main>
    </>
  );
}
