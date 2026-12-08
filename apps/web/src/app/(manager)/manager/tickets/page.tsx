"use client";

import {
  CheckCircle2,
  Clock,
  LifeBuoy,
  MessageSquare,
  Send,
  ShieldCheck,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ProtectedPortalShell } from "@/components/auth/ProtectedPortalShell";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { ApiError, apiFetch } from "@/lib/api";
import { MANAGER_NAV } from "@/lib/portal-nav";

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

interface SupportTicketRow {
  id: string;
  subject: string;
  status: TicketStatus;
  priority: TicketPriority;
  createdAt: string;
  updatedAt: string;
  slaDeadlineAt: string;
  slaHours: number;
  isOverdue: boolean;
  messages: TicketMessage[];
}

const STATUS_BADGE: Record<TicketStatus, string> = {
  OPEN: "bg-amber-100 text-amber-800",
  IN_PROGRESS: "bg-blue-100 text-blue-800",
  RESOLVED: "bg-emerald-100 text-emerald-800",
  CLOSED: "bg-neutral-200 text-neutral-700",
};

const PRIORITY_BADGE: Record<TicketPriority, string> = {
  LOW: "bg-neutral-100 text-neutral-700",
  MEDIUM: "bg-[#EAF0FA] text-[#001B56]",
  HIGH: "bg-[#FFF1E5] text-[#9A4100]",
  URGENT: "bg-red-100 text-red-700",
};

export default function ManagerSupportTicketsPage() {
  const [tickets, setTickets] = useState<SupportTicketRow[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<"" | TicketStatus>("");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [replying, setReplying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [subject, setSubject] = useState("");
  const [priority, setPriority] = useState<TicketPriority>("MEDIUM");
  const [message, setMessage] = useState("");
  const [replyText, setReplyText] = useState("");

  const load = useCallback(async () => {
    setError(null);
    try {
      const data = await apiFetch<SupportTicketRow[]>("/manager/tickets");
      setTickets(data);
      setSelectedId((cur) =>
        cur && data.some((t) => t.id === cur) ? cur : (data[0]?.id ?? null),
      );
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Failed to load support tickets",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleRaiseTicket(e: React.FormEvent) {
    e.preventDefault();
    if (!subject.trim() || !message.trim()) return;
    setSubmitting(true);
    setError(null);
    setSuccess(null);
    try {
      const created = await apiFetch<SupportTicketRow>("/manager/tickets", {
        method: "POST",
        body: JSON.stringify({
          subject: subject.trim(),
          priority,
          message: message.trim(),
        }),
      });
      setSubject("");
      setPriority("MEDIUM");
      setMessage("");
      setSuccess(
        "Ticket raised! Guaranteed resolution within a maximum of 48 hours.",
      );
      await load();
      setSelectedId(created.id);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Failed to raise ticket",
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleReply(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedId || !replyText.trim()) return;
    setReplying(true);
    setError(null);
    try {
      await apiFetch(`/manager/tickets/${selectedId}/reply`, {
        method: "POST",
        body: JSON.stringify({ message: replyText.trim() }),
      });
      setReplyText("");
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to send reply");
    } finally {
      setReplying(false);
    }
  }

  const filteredTickets = useMemo(() => {
    if (!statusFilter) return tickets;
    return tickets.filter((t) => t.status === statusFilter);
  }, [statusFilter, tickets]);

  const selectedTicket =
    filteredTickets.find((t) => t.id === selectedId) ??
    filteredTickets[0] ??
    null;

  return (
    <ProtectedPortalShell
      title="Support Tickets"
      subtitle="RESTOVENT Manager"
      requiredRole="RESTAURANT_MANAGER"
      loginPath="/manager/login"
      navLinks={MANAGER_NAV}
    >
      {/* 48-Hour Resolution Guarantee Banner */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#001B56]/15 bg-[#001B56] px-5 py-4 text-white shadow-xs">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#FF7E18] text-white">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div>
            <p className="text-sm font-bold">
              100% Guaranteed Ticket Resolution within 48 Hours
            </p>
            <p className="mt-0.5 text-xs text-[#EAF0FA]">
              Facing any issue or bug in your portal? Raise a ticket below — our
              Super Admin team reviews and resolves every ticket within a
              maximum of 48 hours.
            </p>
          </div>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold text-white">
          <Clock className="h-3.5 w-3.5 text-[#FF7E18]" />
          Max 48h SLA
        </span>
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

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Raise New Ticket Form */}
        <section className="rounded-2xl border border-[#E5EAF2] bg-white p-5 shadow-xs">
          <div className="flex items-center gap-2 text-[#001B56]">
            <LifeBuoy className="h-4 w-4" />
            <h2 className="text-base font-bold">Raise a Support Ticket</h2>
          </div>
          <p className="mt-1 text-xs text-[#667085]">
            Describe your portal issue and we will reply with a resolution.
          </p>

          <form onSubmit={handleRaiseTicket} className="mt-4 space-y-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#17243D]">
                Subject
              </label>
              <input
                type="text"
                required
                minLength={3}
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="e.g. Printer bill alignment / Menu upload issue"
                className="w-full rounded-xl border border-[#E5EAF2] px-3 py-2 text-sm outline-none focus:border-[#001B56]"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-[#17243D]">
                Priority
              </label>
              <CustomSelect
                value={priority}
                onChange={(v) => setPriority(v as TicketPriority)}
                options={[
                  { value: "LOW", label: "LOW" },
                  { value: "MEDIUM", label: "MEDIUM" },
                  { value: "HIGH", label: "HIGH" },
                  { value: "URGENT", label: "URGENT" },
                ]}
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-[#17243D]">
                Problem / Issue Details
              </label>
              <textarea
                required
                minLength={5}
                rows={4}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Explain the exact issue you are facing..."
                className="w-full rounded-xl border border-[#E5EAF2] px-3 py-2 text-sm outline-none focus:border-[#001B56]"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#001B56] py-2.5 text-xs font-semibold text-white transition hover:bg-[#0B2D70] disabled:opacity-60"
            >
              <Send className="h-3.5 w-3.5" />
              {submitting ? "Submitting Ticket..." : "Submit Support Ticket"}
            </button>
          </form>
        </section>

        {/* Ticket List + Resolution Thread */}
        <section className="space-y-4 lg:col-span-2">
          <div className="flex flex-wrap gap-2">
            {(["", "OPEN", "IN_PROGRESS", "RESOLVED", "CLOSED"] as const).map(
              (st) => (
                <button
                  key={st || "ALL"}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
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

          {loading ? (
            <div className="rounded-2xl border border-[#E5EAF2] bg-white p-8 text-center text-sm text-[#667085]">
              Loading tickets...
            </div>
          ) : filteredTickets.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[#E5EAF2] bg-white p-8 text-center text-sm text-[#667085]">
              No tickets in this status yet.
            </div>
          ) : (
            <div className="grid gap-4 md:grid-cols-5">
              {/* Ticket List */}
              <div className="space-y-2 md:col-span-2">
                {filteredTickets.map((t) => {
                  const active = selectedTicket?.id === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setSelectedId(t.id)}
                      className={`w-full rounded-xl border p-3.5 text-left transition ${
                        active
                          ? "border-[#001B56] bg-[#EAF0FA]/60 shadow-xs"
                          : "border-[#E5EAF2] bg-white hover:bg-[#F4F6FA]"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${STATUS_BADGE[t.status]}`}
                        >
                          {t.status.replace("_", " ")}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${PRIORITY_BADGE[t.priority]}`}
                        >
                          {t.priority}
                        </span>
                      </div>
                      <p className="mt-2 truncate text-xs font-bold text-[#17243D]">
                        {t.subject}
                      </p>
                      <p className="mt-1 text-[11px] text-[#667085]">
                        {new Date(t.createdAt).toLocaleDateString()} ·{" "}
                        {t.messages.length}{" "}
                        {t.messages.length === 1 ? "message" : "messages"}
                      </p>
                    </button>
                  );
                })}
              </div>

              {/* Selected Ticket Thread */}
              {selectedTicket && (
                <div className="flex flex-col justify-between rounded-2xl border border-[#E5EAF2] bg-white p-5 shadow-xs md:col-span-3">
                  <div>
                    <div className="border-b border-[#E5EAF2] pb-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${STATUS_BADGE[selectedTicket.status]}`}
                        >
                          {selectedTicket.status.replace("_", " ")}
                        </span>
                        <span className="text-[11px] font-medium text-[#667085]">
                          {selectedTicket.status === "RESOLVED" ||
                          selectedTicket.status === "CLOSED" ? (
                            <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Resolved
                            </span>
                          ) : (
                            <>
                              Resolve by{" "}
                              {new Date(
                                selectedTicket.slaDeadlineAt,
                              ).toLocaleString()}
                            </>
                          )}
                        </span>
                      </div>
                      <h3 className="mt-2 text-base font-bold text-[#17243D]">
                        {selectedTicket.subject}
                      </h3>
                    </div>

                    <div className="mt-4 max-h-80 space-y-3 overflow-y-auto pr-1">
                      {selectedTicket.messages.map((m) => {
                        const isAdmin = m.sender.scope === "PLATFORM_ADMIN";
                        return (
                          <div
                            key={m.id}
                            className={`rounded-xl border p-3 text-xs ${
                              isAdmin
                                ? "border-emerald-200 bg-emerald-50/70"
                                : "border-[#E5EAF2] bg-[#F4F6FA]"
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="flex items-center gap-1.5 font-bold text-[#17243D]">
                                <MessageSquare className="h-3 w-3" />
                                {isAdmin
                                  ? "Super Admin Support"
                                  : m.sender.fullName}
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
                  </div>

                  <form
                    onSubmit={handleReply}
                    className="mt-4 flex gap-2 border-t border-[#E5EAF2] pt-3"
                  >
                    <input
                      type="text"
                      value={replyText}
                      onChange={(e) => setReplyText(e.target.value)}
                      placeholder="Write a follow-up message..."
                      className="flex-1 rounded-xl border border-[#E5EAF2] px-3 py-2 text-xs outline-none focus:border-[#001B56]"
                    />
                    <button
                      type="submit"
                      disabled={replying || !replyText.trim()}
                      className="rounded-xl bg-[#001B56] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0B2D70] disabled:opacity-50"
                    >
                      {replying ? "Sending..." : "Send"}
                    </button>
                  </form>
                </div>
              )}
            </div>
          )}
        </section>
      </div>
    </ProtectedPortalShell>
  );
}
