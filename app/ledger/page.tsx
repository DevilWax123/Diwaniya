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

interface Transaction {
  id: string;
  cycle_id: string;
  date: string;
  item_name: string;
  amount_sar: number;
  category: "recurring" | "asset" | "loan_repayment" | "loan_issued";
  type: "fixed" | "discretionary";
  status: "approved" | "pending_withdrawal" | "withdrawn";
  due_date?: string | null;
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
  recurring: "متكرر",
  asset: "أصول",
  loan_repayment: "سداد قرض",
  loan_issued: "قرض ممنوح",
};

const TYPE_LABELS: Record<string, string> = {
  fixed: "ثابت",
  discretionary: "تقديري",
};

const STATUS_LABELS: Record<string, string> = {
  approved: "معتمد",
  pending_withdrawal: "بانتظار السحب",
  withdrawn: "مسحوب",
};

const STATUS_BADGE: Record<string, string> = {
  approved: "bg-green-100 text-green-700",
  pending_withdrawal: "bg-yellow-100 text-yellow-700",
  withdrawn: "bg-gray-100 text-gray-500",
};

const NEXT_STATUS: Record<string, string> = {
  approved: "pending_withdrawal",
  pending_withdrawal: "withdrawn",
};

const NEXT_LABEL: Record<string, string> = {
  approved: "طلب سحب",
  pending_withdrawal: "تأكيد السحب",
};

export default function LedgerPage() {
  const [cycles, setCycles] = useState<Cycle[]>([]);
  const [selectedCycle, setSelectedCycle] = useState<string>("");
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [advancing, setAdvancing] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);

  // Filters
  const [filterCategory, setFilterCategory] = useState("");
  const [filterStatus, setFilterStatus] = useState("");
  const [showAddForm, setShowAddForm] = useState(false);
  const [newTx, setNewTx] = useState({
    date: new Date().toISOString().split("T")[0],
    item_name: "",
    amount_sar: "",
    category: "asset",
  });
  const [addingTx, setAddingTx] = useState(false);

  async function loadCycles() {
    try {
      const res = await fetch("/api/cycles");
      if (!res.headers.get("content-type")?.includes("application/json")) {
        setError("خطأ في الخادم");
        setLoading(false);
        return;
      }
      const data = await res.json();
      if (res.ok) {
        const cyclesArray = data.cycles || data;
        setCycles(cyclesArray);
        // Default to active cycle
        const active = cyclesArray.find((c: Cycle) => c.status === "active");
        const defaultId = active?.id ?? cyclesArray[0]?.id ?? "";
        setSelectedCycle(defaultId);
        // If no cycles exist, clear loading state now (loadTransactions won't run)
        if (!defaultId) setLoading(false);
      } else {
        const isArabic = /[\u0600-\u06FF]/.test(data.error ?? "");
        setError(isArabic ? data.error : "خطأ في تحميل الدورات");
        setLoading(false);
      }
    } catch {
      setError("تعذّر الاتصال بالخادم");
      setLoading(false);
    }
  }

  async function loadTransactions(cycleId: string) {
    if (!cycleId) return;
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({ cycle_id: cycleId });
      if (filterCategory) params.set("category", filterCategory);
      if (filterStatus) params.set("status", filterStatus);

      const res = await fetch(`/api/transactions?${params}`);
      if (!res.headers.get("content-type")?.includes("application/json")) {
        setError("خطأ في الخادم");
        setLoading(false);
        return;
      }
      const data = await res.json();
      if (res.ok) {
        setTransactions(data);
      } else {
        const isArabic = /[\u0600-\u06FF]/.test(data.error ?? "");
        setError(isArabic ? data.error : "خطأ في تحميل المعاملات");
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
    if (selectedCycle) {
      loadTransactions(selectedCycle);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedCycle, filterCategory, filterStatus]);

  async function handleAdvance(tx: Transaction) {
    const nextStatus = NEXT_STATUS[tx.status];
    if (!nextStatus) return;
    setAdvancing(tx.id);
    try {
      const res = await fetch(`/api/transactions/${tx.id}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      if (res.ok) {
        await loadTransactions(selectedCycle);
      }
    } finally {
      setAdvancing(null);
    }
  }

  async function handleDelete(tx: Transaction) {
    if (!confirm(`حذف "${tx.item_name}"؟`)) return;
    setDeleting(tx.id);
    try {
      const res = await fetch(`/api/transactions?id=${tx.id}`, { method: "DELETE" });
      if (res.ok) {
        await loadTransactions(selectedCycle);
      }
    } finally {
      setDeleting(null);
    }
  }

  async function addTransaction() {
    if (!newTx.item_name || !newTx.amount_sar || !selectedCycle) return;
    setAddingTx(true);
    try {
      const res = await fetch("/api/transactions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          cycle_id: selectedCycle,
          date: newTx.date,
          item_name: newTx.item_name,
          amount_sar: Number(newTx.amount_sar),
          category: newTx.category,
          type: "discretionary",
          status: "approved",
        }),
      });
      if (res.ok) {
        setShowAddForm(false);
        setNewTx({
          date: new Date().toISOString().split("T")[0],
          item_name: "",
          amount_sar: "",
          category: "asset",
        });
        await loadTransactions(selectedCycle);
      }
    } catch {
      // error
    }
    setAddingTx(false);
  }

  // Summary computations
  // Scheduled = pending_withdrawal with future due_date
  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);
  
  const scheduledTransactions = transactions.filter(
    (t) => t.status === "pending_withdrawal" && t.due_date && new Date(t.due_date) > todayStart
  );
  const scheduledTotal = scheduledTransactions.reduce((s, t) => s + t.amount_sar, 0);

  // totalSpent excludes loan_issued (it's income, not expense)
  const totalSpent = transactions
    .filter((t) => t.category !== "loan_issued")
    .reduce((s, t) => s + t.amount_sar, 0);
  const totalFixed = transactions
    .filter((t) => t.type === "fixed" && t.category !== "loan_issued")
    .reduce((s, t) => s + t.amount_sar, 0);
  const totalDiscretionary = transactions
    .filter((t) => t.type === "discretionary" && t.category !== "loan_issued")
    .reduce((s, t) => s + t.amount_sar, 0);
  const loansIssued = transactions
    .filter((t) => t.category === "loan_issued")
    .reduce((s, t) => s + t.amount_sar, 0);
  const loansRepaid = transactions
    .filter((t) => t.category === "loan_repayment")
    .reduce((s, t) => s + t.amount_sar, 0);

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
      <div className="max-w-6xl mx-auto">
        {/* Header */}
        <div className="mb-6">
          <h1 className="text-2xl font-bold text-gray-900 mb-1">السجل المالي</h1>
          {selectedCycleObj && (
            <p className="text-sm text-gray-500">
              {selectedCycleObj.status === "active" ? "الدورة النشطة" : "دورة مغلقة"}
            </p>
          )}
        </div>

        {/* Filter Bar */}
        <div className="bg-white rounded-xl border border-gray-200 p-4 mb-6 shadow-sm flex flex-wrap gap-3 items-end">
          {/* Cycle selector */}
          <div className="flex-1 min-w-40">
            <label className="block text-xs text-gray-500 mb-1">الدورة</label>
            <select
              value={selectedCycle}
              onChange={(e) => setSelectedCycle(e.target.value)}
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
            >
              {cycles.map((c) => (
                <option key={c.id} value={c.id}>
                  {new Date(c.start_date).toLocaleDateString("ar-SA", {
                    year: "numeric",
                    month: "short",
                  })}{" "}
                  — {new Date(c.end_date).toLocaleDateString("ar-SA", { month: "short", year: "numeric" })}
                  {c.status === "active" ? " (نشطة)" : ""}
                </option>
              ))}
              {cycles.length === 0 && <option value="">لا توجد دورات</option>}
            </select>
          </div>

          {/* Category filter */}
          <div className="min-w-36">
            <label className="block text-xs text-gray-500 mb-1">الفئة</label>
            <select
              value={filterCategory}
              onChange={(e) => setFilterCategory(e.target.value)}
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
            >
              <option value="">الكل</option>
              <option value="recurring">متكرر</option>
              <option value="asset">أصول</option>
              <option value="loan_repayment">سداد قرض</option>
              <option value="loan_issued">قرض ممنوح</option>
            </select>
          </div>

          {/* Status filter */}
          <div className="min-w-40">
            <label className="block text-xs text-gray-500 mb-1">الحالة</label>
            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
            >
              <option value="">الكل</option>
              <option value="approved">معتمد</option>
              <option value="pending_withdrawal">بانتظار السحب</option>
              <option value="withdrawn">مسحوب</option>
            </select>
          </div>
        </div>

        {/* Add Transaction Button */}
        <div className="mb-4">
          <button
            onClick={() => setShowAddForm(!showAddForm)}
            className="bg-blue-600 text-white px-4 py-2 rounded-lg hover:bg-blue-700 text-sm font-medium"
          >
            {showAddForm ? "إلغاء" : "+ إضافة معاملة"}
          </button>
        </div>

        {/* Add Transaction Form */}
        {showAddForm && (
          <div className="bg-white rounded-xl border border-gray-200 p-4 mb-6 shadow-sm">
            <h3 className="text-base font-semibold text-gray-900 mb-4">إضافة معاملة جديدة</h3>
            <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs text-gray-500 mb-1">التاريخ</label>
                <input
                  type="date"
                  value={newTx.date}
                  onChange={(e) => setNewTx({ ...newTx, date: e.target.value })}
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div>
                <label className="block text-xs text-gray-500 mb-1">البند</label>
                <input
                  type="text"
                  value={newTx.item_name}
                  onChange={(e) => setNewTx({ ...newTx, item_name: e.target.value })}
                  placeholder="اسم البند"
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div>
                <label className="block text-xs text-gray-500 mb-1">المبلغ (ريال)</label>
                <input
                  type="number"
                  value={newTx.amount_sar}
                  onChange={(e) => setNewTx({ ...newTx, amount_sar: e.target.value })}
                  placeholder="0"
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div>
                <label className="block text-xs text-gray-500 mb-1">الفئة</label>
                <select
                  value={newTx.category}
                  onChange={(e) => setNewTx({ ...newTx, category: e.target.value })}
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
                >
                  <option value="asset">أصول</option>
                  <option value="loan_repayment">سداد قرض</option>
                  <option value="loan_issued">قرض ممنوح</option>
                </select>
              </div>
            </div>
            <div className="mt-4 flex justify-end gap-3">
              <button
                onClick={() => setShowAddForm(false)}
                className="px-4 py-2 text-sm text-gray-600 bg-gray-100 rounded-lg hover:bg-gray-200"
              >
                إلغاء
              </button>
              <button
                onClick={addTransaction}
                disabled={addingTx || !newTx.item_name || !newTx.amount_sar}
                className="px-4 py-2 text-sm text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-50"
              >
                {addingTx ? "..." : "إضافة"}
              </button>
            </div>
          </div>
        )}

        {/* Table */}
        {loading ? (
          <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-gray-100 bg-gray-50">
                    <th className="text-right py-3 px-4 font-medium text-gray-600">التاريخ</th>
                    <th className="text-right py-3 px-4 font-medium text-gray-600">البند</th>
                    <th className="text-right py-3 px-4 font-medium text-gray-600">المبلغ</th>
                    <th className="text-right py-3 px-4 font-medium text-gray-600">النوع</th>
                    <th className="text-right py-3 px-4 font-medium text-gray-600">الفئة</th>
                    <th className="text-right py-3 px-4 font-medium text-gray-600">الحالة</th>
                    <th className="py-3 px-4" />
                  </tr>
                </thead>
                <tbody>
                  {Array.from({ length: 6 }).map((_, i) => (
                    <tr key={i} className="border-b border-gray-50">
                      <td className="py-3 px-4"><div className="h-4 w-20 bg-gray-200 rounded animate-pulse" /></td>
                      <td className="py-3 px-4"><div className="h-4 w-32 bg-gray-200 rounded animate-pulse" /></td>
                      <td className="py-3 px-4"><div className="h-4 w-16 bg-gray-200 rounded animate-pulse" /></td>
                      <td className="py-3 px-4"><div className="h-4 w-12 bg-gray-200 rounded animate-pulse" /></td>
                      <td className="py-3 px-4"><div className="h-4 w-16 bg-gray-200 rounded animate-pulse" /></td>
                      <td className="py-3 px-4"><div className="h-5 w-20 bg-gray-200 rounded-full animate-pulse" /></td>
                      <td className="py-3 px-4" />
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : error ? (
          <div className="text-center text-red-500 py-16">{error}</div>
        ) : (
          <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-gray-100 bg-gray-50">
                    <th className="text-right py-3 px-4 font-medium text-gray-600">التاريخ</th>
                    <th className="text-right py-3 px-4 font-medium text-gray-600">البند</th>
                    <th className="text-right py-3 px-4 font-medium text-gray-600">المبلغ</th>
                    <th className="text-right py-3 px-4 font-medium text-gray-600">النوع</th>
                    <th className="text-right py-3 px-4 font-medium text-gray-600">الفئة</th>
                    <th className="text-right py-3 px-4 font-medium text-gray-600">الحالة</th>
                    <th className="text-right py-3 px-4 font-medium text-gray-600"></th>
                  </tr>
                </thead>
                <tbody>
                  {transactions.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="text-center text-gray-400 py-12">
                        لا توجد معاملات
                      </td>
                    </tr>
                  ) : (
                    transactions.map((tx) => (
                      <tr
                        key={tx.id}
                        className="border-b border-gray-50 hover:bg-gray-50/50 transition-colors"
                      >
                        <td className="py-3 px-4 text-gray-600 whitespace-nowrap">
                          {formatDate(tx.date)}
                        </td>
                        <td className="py-3 px-4 text-gray-900 font-medium">{tx.item_name}</td>
                        <td className="py-3 px-4 text-gray-900 font-semibold whitespace-nowrap">
                          {formatSAR(tx.amount_sar)}
                        </td>
                        <td className="py-3 px-4 text-gray-600">
                          {TYPE_LABELS[tx.type] ?? tx.type}
                        </td>
                        <td className="py-3 px-4 text-gray-600">
                          {CATEGORY_LABELS[tx.category] ?? tx.category}
                        </td>
                        <td className="py-3 px-4">
                          <span
                            className={`text-xs font-medium px-2.5 py-0.5 rounded-full ${
                              STATUS_BADGE[tx.status] ?? "bg-gray-100 text-gray-600"
                            }`}
                          >
                            {STATUS_LABELS[tx.status] ?? tx.status}
                          </span>
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex gap-2">
                            {NEXT_STATUS[tx.status] && (
                              <button
                                onClick={() => handleAdvance(tx)}
                                disabled={advancing === tx.id}
                                className="text-xs text-blue-600 hover:text-blue-800 hover:bg-blue-50 px-2.5 py-1 rounded-lg transition-colors disabled:opacity-50 whitespace-nowrap"
                              >
                                {advancing === tx.id ? "..." : NEXT_LABEL[tx.status]}
                              </button>
                            )}
                            <button
                              onClick={() => handleDelete(tx)}
                              disabled={deleting === tx.id}
                              className="text-xs text-red-600 hover:text-red-800 hover:bg-red-50 px-2.5 py-1 rounded-lg transition-colors disabled:opacity-50 whitespace-nowrap"
                            >
                              {deleting === tx.id ? "..." : "حذف"}
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
                {/* Summary row */}
                {transactions.length > 0 && (
                  <tfoot>
                    <tr className="border-t-2 border-gray-200 bg-gray-50">
                      <td
                        colSpan={2}
                        className="py-3 px-4 text-sm font-semibold text-gray-700"
                      >
                        المجموع
                      </td>
                      <td className="py-3 px-4 text-sm font-bold text-gray-900 whitespace-nowrap">
                        {formatSAR(totalSpent)}
                      </td>
                      <td colSpan={4} className="py-3 px-4">
                        <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-gray-600">
                          {scheduledTotal > 0 && (
                            <span>
                              مستقبلي: <strong className="text-blue-600">{formatSAR(scheduledTotal)}</strong>
                            </span>
                          )}
                          <span>
                            ثابت: <strong>{formatSAR(totalFixed)}</strong>
                          </span>
                          <span>
                            تقديري: <strong>{formatSAR(totalDiscretionary)}</strong>
                          </span>
                          {loansIssued > 0 && (
                            <span>
                              قروض ممنوحة: <strong>{formatSAR(loansIssued)}</strong>
                            </span>
                          )}
                          {loansRepaid > 0 && (
                            <span>
                              قروض مسددة: <strong>{formatSAR(loansRepaid)}</strong>
                            </span>
                          )}
                        </div>
                      </td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </div>
        )}
      </div>
    </main>
    </>
  );
}
