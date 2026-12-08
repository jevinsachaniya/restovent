"use client";

import {
  AlertCircle,
  CheckCircle2,
  Clock,
  MessageSquare,
  RefreshCw,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ProtectedPortalShell } from "@/components/auth/ProtectedPortalShell";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { ApiError, apiFetch } from "@/lib/api";
import { SUPER_ADMIN_NAV } from "@/lib/portal-nav";

type TicketStatus = "OPEN" | "IN_PROGRESS" | "RESOLVED" | "CLOSED";
type TicketPriority = "LOW" | "MEDIUM" | "HIGH" | "URGENT";

interface TicketMessage {
  id: string;
  message: string;
  createdAt: string;
  sender: {
    id: string;
    fullName: string;
    scope: "PLATFORM_ADMIN" | "RESTAURANT_STAFF";
  };
}

interface AdminSupportTicket {
  id: string;
  subject: string;
  status: TicketStatus;
  priority: TicketPriority;
  createdAt: string;
  updatedAt: string;
  slaDeadlineAt: string;
  isOverdue: boolean;
  restaurant: {
    id: string;
    name: string;
    slug: string;
    email: string;
    phone: string;
  };
  messages: TicketMessage[];
}

const STATUS_BADGE: Record<TicketStatus, string> = {
  OPEN: "bg-amber-100 text-amber-800",
  IN_PROGRESS: "bg-blue-100 text-blue-800",
  RESOLVED: "bg-emerald-100 text-emerald-800",
  CLOSED: "bg-neutral-200 text-neutral-700",
};

export default function SuperAdminTicketsPage() {
  const [tickets, setTickets] = useState<AdminSupportTicket[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<"" | TicketStatus>("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [nextStatus, setNextStatus] = useState<TicketStatus>("IN_PROGRESS");
  const [replyMessage, setReplyMessage] = useState("");

  const load = useCallback(async () => {
    setError(null);
    try {
      const data = await apiFetch<AdminSupportTicket[]>(
        "/super-admin/tickets",
      );
      setTickets(data);
      setSelectedId((cur) => {
        const next =
          cur && data.some((t) => t.id === cur) ? cur : (data[0]?.id ?? null);
        const found = data.find((t) => t.id === next);
        if (found) setNextStatus(found.status);
        return next;
      });
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Failed to load tickets",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const filteredTickets = useMemo(() => {
    if (!statusFilter) return tickets;
    return tickets.filter((t) => t.status === statusFilter);
  }, [statusFilter, tickets]);

  const selectedTicket =
    filteredTickets.find((t) => t.id === selectedId) ??
    filteredTickets[0] ??
    null;

  async function handleUpdateTicket(overrideStatus?: TicketStatus) {
    if (!selectedTicket) return;
    setSaving(true);
    setError(null);
    setSuccess(null);
    const targetStatus = overrideStatus ?? nextStatus;
    try {
      await apiFetch(`/super-admin/tickets/${selectedTicket.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          status: targetStatus,
          ...(replyMessage.trim() ? { message: replyMessage.trim() } : {}),
        }),
      });
      setReplyMessage("");
      setNextStatus(targetStatus);
      setSuccess(
        `Ticket updated to ${targetStatus}${replyMessage.trim() ? " with reply sent to Manager" : ""}.`,
      );
      await load();
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Failed to update ticket",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <ProtectedPortalShell
      title="Support Tickets"
      subtitle="RESTOVENT Super Admin"
      requiredRole="SUPER_ADMIN"
      loginPath="/super-admin/login"
      navLinks={SUPER_ADMIN_NAV}
    >
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {(["", "OPEN", "IN_PROGRESS", "RESOLVED", "CLOSED"] as const).map(
            (st) => (
              <button
                key={st || "ALL"}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                  statusFilter === st
                    ? "bg-[#001B56] text-white"
                    : "border border-[#E5EAF2] bg-white text-[#17243D] hover:bg-[#EAF0FA]"
                }`}
              >
                {st ? st.replace("_", " ") : `All (${tickets.length})`}
              </button>
            ),
          )}
        </div>
        <button
          type="button"
          onClick={() => void load()}
          className="inline-flex items-center gap-1.5 rounded-xl border border-[#E5EAF2] bg-white px-3 py-2 text-xs font-semibold text-[#17243D] hover:bg-[#EAF0FA]"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Refresh
        </button>
      </div>

      {error && (
        <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700">
          {error}
        </div>
      )}
      {success && (
        <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-700">
          {success}
        </div>
      )}

      {loading ? (
        <div className="rounded-2xl border border-[#E5EAF2] bg-white p-8 text-center text-sm text-[#667085]">
          Loading support tickets...
        </div>
      ) : filteredTickets.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#E5EAF2] bg-white p-8 text-center text-sm text-[#667085]">
          No support tickets found.
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-5">
          {/* Ticket List */}
          <div className="space-y-2.5 lg:col-span-2">
            {filteredTickets.map((t) => {
              const active = selectedTicket?.id === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setSelectedId(t.id);
                    setNextStatus(t.status);
                    setSuccess(null);
                  }}
                  className={`w-full rounded-2xl border p-4 text-left transition ${
                    active
                      ? "border-[#001B56] bg-[#EAF0FA]/60 shadow-xs"
                      : "border-[#E5EAF2] bg-white hover:bg-[#F4F6FA]"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${STATUS_BADGE[t.status]}`}
                    >
                      {t.status.replace("_", " ")}
                    </span>
                    <span className="text-[10px] font-bold text-[#667085]">
                      {t.priority}
                    </span>
                  </div>
                  <p className="mt-2 truncate text-sm font-bold text-[#17243D]">
                    {t.subject}
                  </p>
                  <p className="mt-0.5 text-xs font-medium text-[#001B56]">
                    {t.restaurant.name}
                  </p>
                  <div className="mt-1.5 flex items-center justify-between text-[11px] text-[#667085]">
                    <span>{new Date(t.createdAt).toLocaleString()}</span>
                    {t.isOverdue && (
                      <span className="inline-flex items-center gap-1 font-semibold text-red-600">
                        <AlertCircle className="h-3 w-3" />
                        SLA Overdue
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Ticket Detail + Resolution Form */}
          {selectedTicket && (
            <div className="rounded-2xl border border-[#E5EAF2] bg-white p-6 shadow-xs lg:col-span-3">
              <div className="border-b border-[#E5EAF2] pb-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-semibold text-[#001B56]">
                      {selectedTicket.restaurant.name} ·{" "}
                      {selectedTicket.restaurant.phone}
                    </p>
                    <h2 className="mt-1 text-lg font-bold text-[#17243D]">
                      {selectedTicket.subject}
                    </h2>
                  </div>
                  <span
                    className={`rounded-full px-3 py-1 text-xs font-bold ${STATUS_BADGE[selectedTicket.status]}`}
                  >
                    {selectedTicket.status.replace("_", " ")}
                  </span>
                </div>
                <p className="mt-2 flex items-center gap-1.5 text-xs text-[#667085]">
                  <Clock className="h-3.5 w-3.5" />
                  48h SLA Deadline:{" "}
                  {new Date(selectedTicket.slaDeadlineAt).toLocaleString()}
                </p>
              </div>

              <div className="mt-4 max-h-72 space-y-3 overflow-y-auto pr-1">
                {selectedTicket.messages.map((m) => {
                  const isAdmin = m.sender.scope === "PLATFORM_ADMIN";
                  return (
                    <div
                      key={m.id}
                      className={`rounded-xl border p-3.5 text-xs ${
                        isAdmin
                          ? "border-emerald-200 bg-emerald-50/70"
                          : "border-[#E5EAF2] bg-[#F4F6FA]"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="flex items-center gap-1.5 font-bold text-[#17243D]">
                          <MessageSquare className="h-3 w-3" />
                          {isAdmin ? "Super Admin (You)" : m.sender.fullName}
                        </span>
                        <span className="text-[10px] text-[#667085]">
                          {new Date(m.createdAt).toLocaleString()}
                        </span>
                      </div>
                      <p className="mt-1.5 whitespace-pre-wrap leading-relaxed text-[#17243D]">
                        {m.message}
                      </p>
                    </div>
                  );
                })}
              </div>

              <div className="mt-5 space-y-3 border-t border-[#E5EAF2] pt-4">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-[#17243D]">
                      Update Status
                    </label>
                    <CustomSelect
                      value={nextStatus}
                      onChange={(v) => setNextStatus(v as TicketStatus)}
                      options={[
                        { value: "OPEN", label: "OPEN" },
                        { value: "IN_PROGRESS", label: "IN PROGRESS" },
                        { value: "RESOLVED", label: "RESOLVED" },
                        { value: "CLOSED", label: "CLOSED" },
                      ]}
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#17243D]">
                    Resolution / Reply Message (sent to Manager)
                  </label>
                  <textarea
                    rows={3}
                    value={replyMessage}
                    onChange={(e) => setReplyMessage(e.target.value)}
                    placeholder="Write your solution or reply for the restaurant manager..."
                    className="w-full rounded-xl border border-[#E5EAF2] px-3.5 py-2 text-sm outline-none focus:border-[#001B56]"
                  />
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void handleUpdateTicket()}
                    className="rounded-xl bg-[#001B56] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#0B2D70] disabled:opacity-60"
                  >
                    {saving ? "Saving..." : "Send Reply & Update Status"}
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void handleUpdateTicket("RESOLVED")}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Mark Resolved
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </ProtectedPortalShell>
  );
}
