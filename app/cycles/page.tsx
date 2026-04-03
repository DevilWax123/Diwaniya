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
  total_budget: number;
  status: "active" | "closed";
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
    month: "long",
    day: "numeric",
  });
}

export default function CyclesPage() {
  const [cycles, setCycles] = useState<Cycle[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [carryForwardBalance, setCarryForwardBalance] = useState(0);

  // New cycle form
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({
    start_date: "",
    end_date: "",
    total_budget: "",
  });
  const [formError, setFormError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // Edit state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editValues, setEditValues] = useState({ total_budget: "" });
  const [editError, setEditError] = useState("");
  const [editSaving, setEditSaving] = useState(false);

  async function loadCycles() {
    setLoading(true);
    try {
      const res = await fetch("/api/cycles");
      const ct = res.headers.get("content-type") ?? "";
      if (!ct.includes("application/json")) {
        setError("خطأ في الخادم");
        setLoading(false);
        return;
      }
      const data = await res.json();
      if (res.ok) {
        setCycles(data.cycles || data);
        setCarryForwardBalance(data.carryForwardBalance || 0);
      } else {
        // Only surface Arabic errors from our API; hide raw technical errors
        const isArabic = /[\u0600-\u06FF]/.test(data.error ?? "");
        setError(isArabic ? data.error : "خطأ في تحميل الدورات");
      }
    } catch {
      setError("تعذّر الاتصال بالخادم");
    }
    setLoading(false);
  }

  useEffect(() => {
    loadCycles();
  }, []);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setFormError("");
    setSubmitting(true);

    try {
      const res = await fetch("/api/cycles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          start_date: form.start_date,
          end_date: form.end_date,
          total_budget: Number(form.total_budget),
        }),
      });

      const data = await res.json();
      if (res.ok) {
        setForm({ start_date: "", end_date: "", total_budget: "" });
        setShowForm(false);
        // Show message if carry forward was added
        if (data.carryForwardAdded > 0) {
          alert(`تم إضافة رصيد سابق: ${formatSAR(data.carryForwardAdded)}`);
        }
        await loadCycles();
      } else {
        const isArabic = /[\u0600-\u06FF]/.test(data.error ?? "");
        setFormError(isArabic ? data.error : "فشل إنشاء الدورة");
      }
    } catch {
      setFormError("تعذّر الاتصال بالخادم");
    }
    setSubmitting(false);
  }

  function startEdit(cycle: Cycle) {
    setEditingId(cycle.id);
    setEditValues({
      total_budget: String(cycle.total_budget),
    });
    setEditError("");
  }

  async function handleSaveEdit(id: string) {
    setEditSaving(true);
    setEditError("");
    try {
      const res = await fetch(`/api/cycles/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          total_budget: Number(editValues.total_budget),
        }),
      });

      const data = await res.json();
      if (res.ok) {
        setEditingId(null);
        await loadCycles();
      } else {
        const isArabic = /[\u0600-\u06FF]/.test(data.error ?? "");
        setEditError(isArabic ? data.error : "فشل الحفظ");
      }
    } catch {
      setEditError("تعذّر الاتصال بالخادم");
    }
    setEditSaving(false);
  }

  async function handleDelete(id: string) {
    if (!confirm("هل أنت متأكد من حذف هذه الدورة؟ سيتم حذف جميع المعاملات المرتبطة.")) return;

    const res = await fetch(`/api/cycles/${id}`, {
      method: "DELETE",
    });

    if (res.ok) {
      await loadCycles();
    }
  }

  async function handleClose(id: string) {
    if (!confirm("هل تريد إغلاق هذه الدورة؟")) return;

    const res = await fetch(`/api/cycles/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "closed" }),
    });

    const data = await res.json();
    
    if (res.ok) {
      // Show warning if there are unpaid loans
      if (data.warning) {
        alert(data.warning + "\n\n" + (data.unpaidLoans?.join("\n") || ""));
      }
      await loadCycles();
    } else {
      alert("Error: " + (data.error || "Unknown error"));
    }
  }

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
        <div className="max-w-4xl mx-auto">
          {/* Header */}
          <div className="flex items-center justify-between mb-8">
            <h1 className="text-2xl font-bold text-gray-900">إدارة الدورات</h1>
            <button
              onClick={() => setShowForm((v) => !v)}
              className="bg-blue-600 text-white px-4 py-2 rounded-lg hover:bg-blue-700 transition-colors text-sm font-medium"
            >
              {showForm ? "إلغاء" : "+ دورة جديدة"}
            </button>
          </div>

          {/* Carry Forward Balance */}
          {carryForwardBalance > 0 && (
            <div className="bg-green-50 border border-green-200 rounded-xl p-4 mb-6">
              <div className="flex items-center justify-between">
                <span className="text-sm text-green-800">رصيد الدورة السابقة</span>
                <span className="text-lg font-bold text-green-700">{formatSAR(carryForwardBalance)}</span>
              </div>
              <p className="text-xs text-green-600 mt-1">سيُضاف تلقائياً عند إنشاء دورة جديدة</p>
            </div>
          )}

          {/* New Cycle Form */}
          {showForm && (
            <form
              onSubmit={handleCreate}
              className="bg-white rounded-xl border border-gray-200 p-6 mb-6 shadow-sm"
            >
              <h2 className="text-lg font-semibold text-gray-800 mb-4">إنشاء دورة جديدة</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm text-gray-600 mb-1">تاريخ البداية</label>
                  <input
                    type="date"
                    required
                    value={form.start_date}
                    onChange={(e) => setForm({ ...form, start_date: e.target.value })}
                    className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-sm text-gray-600 mb-1">تاريخ النهاية</label>
                  <input
                    type="date"
                    required
                    value={form.end_date}
                    onChange={(e) => setForm({ ...form, end_date: e.target.value })}
                    className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-sm text-gray-600 mb-1">الميزانية الكلية (ريال)</label>
                  <input
                    type="number"
                    required
                    min="0"
                    value={form.total_budget}
                    onChange={(e) => setForm({ ...form, total_budget: e.target.value })}
                    className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                    placeholder="مثال: 5000"
                  />
                </div>
              </div>
              {formError && (
                <p className="text-red-600 text-sm mt-3">{formError}</p>
              )}
              <div className="flex justify-end mt-4">
                <button
                  type="submit"
                  disabled={submitting}
                  className="bg-blue-600 text-white px-6 py-2 rounded-lg hover:bg-blue-700 transition-colors text-sm font-medium disabled:opacity-50"
                >
                  {submitting ? "جاري الإنشاء..." : "إنشاء الدورة"}
                </button>
              </div>
            </form>
          )}

          {/* Cycles List */}
          {loading ? (
            <div className="space-y-4">
              {Array.from({ length: 2 }).map((_, i) => (
                <div key={i} className="bg-white rounded-xl border border-gray-200 shadow-sm p-5">
                  <div className="flex items-center gap-3 mb-4">
                    <div className="h-5 w-12 bg-gray-200 rounded-full animate-pulse" />
                    <div className="h-4 w-48 bg-gray-200 rounded animate-pulse" />
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <div className="h-3 w-20 bg-gray-200 rounded animate-pulse mb-2" />
                      <div className="h-5 w-24 bg-gray-200 rounded animate-pulse" />
                    </div>
                    <div>
                      <div className="h-3 w-20 bg-gray-200 rounded animate-pulse mb-2" />
                      <div className="h-5 w-24 bg-gray-200 rounded animate-pulse" />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : error ? (
            <div className="text-center text-red-500 py-12">{error}</div>
          ) : cycles.length === 0 ? (
            <div className="text-center text-gray-400 py-12">لا توجد دورات بعد</div>
          ) : (
            <div className="space-y-4">
              {cycles.map((cycle) => (
                <div
                  key={cycle.id}
                  className={`bg-white rounded-xl border shadow-sm p-5 ${
                    cycle.status === "active"
                      ? "border-green-300 bg-green-50/30"
                      : "border-gray-200"
                  }`}
                >
                  <div className="flex items-start justify-between">
                    <div className="flex-1">
                      <div className="flex items-center gap-3 mb-2">
                        <span
                          className={`text-xs font-medium px-2.5 py-0.5 rounded-full ${
                            cycle.status === "active"
                              ? "bg-green-100 text-green-700"
                              : "bg-gray-100 text-gray-600"
                          }`}
                        >
                          {cycle.status === "active" ? "نشطة" : "مغلقة"}
                        </span>
                        <span className="text-sm text-gray-500">
                          {formatDate(cycle.start_date)} — {formatDate(cycle.end_date)}
                        </span>
                      </div>

                      {editingId === cycle.id ? (
                        <div className="grid grid-cols-2 gap-3 mt-3">
                          <div>
                            <label className="block text-xs text-gray-500 mb-1">الميزانية الكلية</label>
                            <input
                              type="number"
                              min="0"
                              value={editValues.total_budget}
                              onChange={(e) =>
                                setEditValues({ ...editValues, total_budget: e.target.value })
                              }
                              className="w-full border border-gray-300 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                            />
                          </div>
                        </div>
                      ) : (
                        <div className="grid grid-cols-2 gap-4 mt-2">
                          <div>
                            <span className="text-xs text-gray-500 block">الميزانية الكلية</span>
                            <span className="text-base font-semibold text-gray-900">
                              {formatSAR(cycle.total_budget)}
                            </span>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Actions */}
                    <div className="flex items-center gap-2 mr-4">
                      {editingId === cycle.id ? (
                        <>
                          <button
                            onClick={() => handleSaveEdit(cycle.id)}
                            disabled={editSaving}
                            className="text-xs bg-blue-600 text-white px-3 py-1.5 rounded-lg hover:bg-blue-700 disabled:opacity-50"
                          >
                            {editSaving ? "..." : "حفظ"}
                          </button>
                          <button
                            onClick={() => setEditingId(null)}
                            className="text-xs text-gray-500 px-3 py-1.5 rounded-lg hover:bg-gray-100"
                          >
                            إلغاء
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            onClick={() => startEdit(cycle)}
                            className="text-xs text-blue-600 px-3 py-1.5 rounded-lg hover:bg-blue-50"
                          >
                            تعديل
                          </button>
                          {cycle.status === "active" && (
                            <>
                              <button
                                onClick={() => handleClose(cycle.id)}
                                className="text-xs text-red-600 px-3 py-1.5 rounded-lg hover:bg-red-50"
                              >
                                إغلاق الدورة
                              </button>
                            </>
                          )}
                          <button
                            onClick={() => handleDelete(cycle.id)}
                            className="text-xs text-red-600 px-3 py-1.5 rounded-lg hover:bg-red-50"
                          >
                            حذف
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </main>
    </>
  );
}
