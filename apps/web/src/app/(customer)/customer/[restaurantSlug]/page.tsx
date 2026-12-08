"use client";

import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { RestoventLogo } from "@/components/brand/RestoventLogo";
import { ThemeToggle } from "@/components/theme/ThemeProvider";
import { ApiError, apiFetch } from "@/lib/api";
import {
  CartAddon,
  CartLine,
  computeCartSubtotal,
  loadCart,
  saveCart,
} from "@/lib/customer-cart";

interface TableSessionInfo {
  sessionId: string;
  restaurantName: string;
  restaurantSlug: string;
  branchId: string;
  branchName: string;
  tableNumber: string;
  tableName: string | null;
  tableCapacity?: number;
  groupCode?: string;
  guestCount?: number;
  isGroupOwner?: boolean;
}

interface TableChoiceSummary {
  restaurantId: string;
  restaurantSlug: string;
  restaurantName: string;
  branchId: string;
  branchName: string;
  tableId: string;
  tableNumber: string;
  tableName: string | null;
  capacity: number;
  allocatedSeats: number;
  availableSeats: number;
  activeGroupCount: number;
}

interface GroupInvitationSummary {
  id: string;
  isActive: boolean;
  expiresAt: string;
  revokedAt: string | null;
  createdAt: string;
}

interface MenuVariant {
  id: string;
  name: string;
  price: string;
  isDefault: boolean;
}

interface MenuAddonOption {
  id: string;
  name: string;
  price: string;
}

interface MenuAddonGroup {
  id: string;
  name: string;
  isRequired: boolean;
  minSelections: number;
  maxSelections: number;
  options: MenuAddonOption[];
}

interface MenuItem {
  id: string;
  name: string;
  nameGu: string | null;
  description: string | null;
  basePrice: string;
  isVeg: boolean;
  foodLabel: string | null;
  imageUrl: string | null;
  prepTimeMinutes: number | null;
  variants: MenuVariant[];
  addonGroups: MenuAddonGroup[];
}

interface MenuCategory {
  id: string;
  name: string;
  description: string | null;
  items: MenuItem[];
}

interface SessionOrderSummary {
  id: string;
  orderNumber: string;
  status: string;
  subtotal: string;
  createdAt: string;
}

function VegMark({ isVeg, label }: { isVeg: boolean; label: string | null }) {
  const veg = label ? label.toUpperCase() === "VEG" : isVeg;
  return (
    <span
      title={label || (veg ? "Veg" : "Non-Veg")}
      className={`inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-xs border ${
        veg ? "border-emerald-600" : "border-rose-600"
      }`}
    >
      <span
        className={`h-2 w-2 rounded-full ${
          veg ? "bg-emerald-600" : "bg-rose-600"
        }`}
      />
    </span>
  );
}

function CustomerMenuContent() {
  const params = useParams<{ restaurantSlug: string }>();
  const searchParams = useSearchParams();
  const restaurantSlug = params.restaurantSlug;
  const qrToken = searchParams.get("t");

  const [session, setSession] = useState<TableSessionInfo | null>(null);
  const [tableChoice, setTableChoice] = useState<TableChoiceSummary | null>(
    null,
  );
  const [choiceMode, setChoiceMode] = useState<"none" | "start" | "join">(
    "none",
  );
  const [guestCountInput, setGuestCountInput] = useState("2");
  const [joinCodeInput, setJoinCodeInput] = useState("");
  const [additionalGuestsInput, setAdditionalGuestsInput] = useState("0");
  const [submittingChoice, setSubmittingChoice] = useState(false);
  const [choiceError, setChoiceError] = useState<string | null>(null);
  const [inviteModalOpen, setInviteModalOpen] = useState(false);
  const [latestInviteCode, setLatestInviteCode] = useState<string | null>(null);
  const [invitations, setInvitations] = useState<GroupInvitationSummary[]>([]);
  const [inviteBusy, setInviteBusy] = useState(false);
  const [categories, setCategories] = useState<MenuCategory[]>([]);
  const [sessionOrders, setSessionOrders] = useState<SessionOrderSummary[]>([]);
  const [cart, setCart] = useState<CartLine[]>([]);
  const [search, setSearch] = useState("");
  const [vegOnly, setVegOnly] = useState(false);
  const [activeCatId, setActiveCatId] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Customization modal state
  const [customizing, setCustomizing] = useState<MenuItem | null>(null);
  const [selectedVariantId, setSelectedVariantId] = useState<string>("");
  const [selectedAddonIds, setSelectedAddonIds] = useState<string[]>([]);
  const [modalQty, setModalQty] = useState(1);
  const [modalError, setModalError] = useState<string | null>(null);

  const loadSessionWorkspace = useCallback(
    async (resolvedSession: TableSessionInfo) => {
      setSession(resolvedSession);
      setTableChoice(null);
      setCart(loadCart(resolvedSession.sessionId));
      try {
        const storedCode = window.sessionStorage.getItem(
          `rv_invite_${resolvedSession.sessionId}`,
        );
        if (storedCode) setLatestInviteCode(storedCode);
      } catch {
        // Ignore storage errors
      }

      const [menuRes, ordersRes] = await Promise.all([
        apiFetch<{ categories: MenuCategory[] }>(
          `/public/restaurants/${restaurantSlug}/menu?branchId=${resolvedSession.branchId}`,
          {},
          false,
        ),
        apiFetch<SessionOrderSummary[]>("/public/orders", {}, false).catch(
          () => [],
        ),
      ]);
      setCategories(menuRes.categories);
      setSessionOrders(ordersRes);
    },
    [restaurantSlug],
  );

  const bootstrap = useCallback(async () => {
    setLoading(true);
    setError(null);
    setChoiceError(null);
    try {
      if (qrToken) {
        const inspectRes = await apiFetch<
          | {
              resumed: true;
              requiresChoice: false;
              session: TableSessionInfo;
            }
          | {
              resumed: false;
              requiresChoice: true;
              table: TableChoiceSummary;
            }
        >(
          "/public/qr-sessions/inspect",
          {
            method: "POST",
            body: JSON.stringify({ restaurantSlug, token: qrToken }),
          },
          false,
        );

        if (inspectRes.resumed) {
          await loadSessionWorkspace(inspectRes.session);
        } else {
          setSession(null);
          setTableChoice(inspectRes.table);
          setGuestCountInput(
            String(Math.min(2, Math.max(1, inspectRes.table.availableSeats))),
          );
        }
      } else {
        const res = await apiFetch<{ session: TableSessionInfo }>(
          "/public/qr-sessions/current",
          {},
          false,
        );
        if (res.session.restaurantSlug !== restaurantSlug) {
          throw new Error("Please scan the table QR code to start ordering.");
        }
        await loadSessionWorkspace(res.session);
      }
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : err instanceof Error
            ? err.message
            : "Please scan a valid table QR code to view the menu.",
      );
    } finally {
      setLoading(false);
    }
  }, [loadSessionWorkspace, qrToken, restaurantSlug]);

  async function handleStartSeparateGroup(e: React.FormEvent) {
    e.preventDefault();
    if (!qrToken) return;
    setSubmittingChoice(true);
    setChoiceError(null);
    try {
      const guestCount = Math.max(1, Math.floor(Number(guestCountInput) || 1));
      const res = await apiFetch<{
        session: TableSessionInfo;
        invitationCode: string;
      }>(
        "/public/qr-sessions/start-group",
        {
          method: "POST",
          body: JSON.stringify({
            restaurantSlug,
            token: qrToken,
            guestCount,
          }),
        },
        false,
      );
      setLatestInviteCode(res.invitationCode);
      try {
        window.sessionStorage.setItem(
          `rv_invite_${res.session.sessionId}`,
          res.invitationCode,
        );
      } catch {
        // Ignore storage errors
      }
      await loadSessionWorkspace(res.session);
    } catch (err) {
      setChoiceError(
        err instanceof ApiError
          ? err.message
          : "Could not start a separate group right now.",
      );
    } finally {
      setSubmittingChoice(false);
    }
  }

  async function handleJoinExistingGroup(e: React.FormEvent) {
    e.preventDefault();
    if (!qrToken) return;
    setSubmittingChoice(true);
    setChoiceError(null);
    try {
      const additionalGuests = Math.max(
        0,
        Math.floor(Number(additionalGuestsInput) || 0),
      );
      const res = await apiFetch<{ session: TableSessionInfo }>(
        "/public/qr-sessions/join-group",
        {
          method: "POST",
          body: JSON.stringify({
            restaurantSlug,
            token: qrToken,
            invitationCode: joinCodeInput.trim(),
            additionalGuests,
          }),
        },
        false,
      );
      await loadSessionWorkspace(res.session);
    } catch (err) {
      setChoiceError(
        err instanceof ApiError
          ? err.message
          : "Invalid, expired, or revoked group invitation code.",
      );
    } finally {
      setSubmittingChoice(false);
    }
  }

  async function openInviteModal() {
    setInviteModalOpen(true);
    try {
      const list = await apiFetch<GroupInvitationSummary[]>(
        "/public/qr-sessions/invitations",
        {},
        false,
      );
      setInvitations(list);
    } catch {
      // Ignore transient errors
    }
  }

  async function handleCreateNewInvite() {
    setInviteBusy(true);
    try {
      const res = await apiFetch<
        GroupInvitationSummary & { invitationCode: string }
      >(
        "/public/qr-sessions/invitations",
        { method: "POST", body: JSON.stringify({}) },
        false,
      );
      setLatestInviteCode(res.invitationCode);
      if (session) {
        try {
          window.sessionStorage.setItem(
            `rv_invite_${session.sessionId}`,
            res.invitationCode,
          );
        } catch {
          // Ignore storage errors
        }
      }
      const list = await apiFetch<GroupInvitationSummary[]>(
        "/public/qr-sessions/invitations",
        {},
        false,
      );
      setInvitations(list);
    } finally {
      setInviteBusy(false);
    }
  }

  async function handleRevokeInvite(invitationId: string) {
    setInviteBusy(true);
    try {
      await apiFetch(
        `/public/qr-sessions/invitations/${invitationId}/revoke`,
        { method: "POST", body: JSON.stringify({}) },
        false,
      );
      const list = await apiFetch<GroupInvitationSummary[]>(
        "/public/qr-sessions/invitations",
        {},
        false,
      );
      setInvitations(list);
    } finally {
      setInviteBusy(false);
    }
  }

  useEffect(() => {
    void bootstrap();
  }, [bootstrap]);

  const filteredCategories = useMemo(() => {
    const q = search.trim().toLowerCase();
    return categories
      .filter((c) => !activeCatId || c.id === activeCatId)
      .map((c) => ({
        ...c,
        items: c.items.filter((i) => {
          if (vegOnly) {
            const isVegItem = i.foodLabel
              ? i.foodLabel.toUpperCase() === "VEG"
              : i.isVeg;
            if (!isVegItem) return false;
          }
          if (!q) return true;
          return (
            i.name.toLowerCase().includes(q) ||
            (i.nameGu?.toLowerCase().includes(q) ?? false) ||
            (i.description?.toLowerCase().includes(q) ?? false)
          );
        }),
      }))
      .filter((c) => c.items.length > 0);
  }, [activeCatId, categories, search, vegOnly]);

  function openItemModal(item: MenuItem) {
    if (item.variants.length === 0 && item.addonGroups.length === 0) {
      addLineToCart(item, undefined, [], 1);
      return;
    }
    const defaultVar =
      item.variants.find((v) => v.isDefault) ?? item.variants[0];
    setSelectedVariantId(defaultVar ? defaultVar.id : "");
    setSelectedAddonIds([]);
    setModalQty(1);
    setModalError(null);
    setCustomizing(item);
  }

  function toggleAddon(optionId: string, group: MenuAddonGroup) {
    setSelectedAddonIds((prev) => {
      if (prev.includes(optionId)) {
        return prev.filter((id) => id !== optionId);
      }
      const groupOptionIds = new Set(group.options.map((o) => o.id));
      const countInGroup = prev.filter((id) => groupOptionIds.has(id)).length;
      if (countInGroup >= group.maxSelections) {
        if (group.maxSelections === 1) {
          return [...prev.filter((id) => !groupOptionIds.has(id)), optionId];
        }
        return prev;
      }
      return [...prev, optionId];
    });
  }

  function confirmCustomization() {
    if (!customizing) return;
    for (const g of customizing.addonGroups) {
      const groupOptionIds = new Set(g.options.map((o) => o.id));
      const count = selectedAddonIds.filter((id) =>
        groupOptionIds.has(id),
      ).length;
      if (count < g.minSelections) {
        setModalError(
          `Please select at least ${g.minSelections} option(s) for "${g.name}"`,
        );
        return;
      }
    }

    const variant = customizing.variants.find(
      (v) => v.id === selectedVariantId,
    );
    const allOptions = customizing.addonGroups.flatMap((g) => g.options);
    const chosenAddons: CartAddon[] = selectedAddonIds
      .map((id) => allOptions.find((o) => o.id === id))
      .filter((o): o is MenuAddonOption => Boolean(o))
      .map((o) => ({ id: o.id, name: o.name, price: Number(o.price) }));

    addLineToCart(customizing, variant, chosenAddons, modalQty);
    setCustomizing(null);
  }

  function addLineToCart(
    item: MenuItem,
    variant: MenuVariant | undefined,
    addons: CartAddon[],
    qty = 1,
  ) {
    if (!session) return;
    const sortedAddonIds = addons
      .map((a) => a.id)
      .sort()
      .join(",");
    const lineKey = `${item.id}:${variant?.id ?? "base"}:${sortedAddonIds}`;
    const unitBasePrice = variant
      ? Number(variant.price)
      : Number(item.basePrice);

    setCart((prev) => {
      const existing = prev.find((l) => l.lineKey === lineKey);
      const next = existing
        ? prev.map((l) =>
            l.lineKey === lineKey ? { ...l, quantity: l.quantity + qty } : l,
          )
        : [
            ...prev,
            {
              lineKey,
              menuItemId: item.id,
              name: item.name,
              variantId: variant?.id,
              variantName: variant?.name,
              unitBasePrice,
              addons,
              quantity: qty,
            },
          ];
      saveCart(session.sessionId, next);
      return next;
    });
  }

  function updateSimpleItemQty(itemId: string, delta: number) {
    if (!session) return;
    const simpleKey = `${itemId}:base:`;
    setCart((prev) => {
      const next = prev
        .map((l) =>
          l.lineKey === simpleKey ? { ...l, quantity: l.quantity + delta } : l,
        )
        .filter((l) => l.quantity > 0);
      saveCart(session.sessionId, next);
      return next;
    });
  }

  const totalCount = cart.reduce((acc, l) => acc + l.quantity, 0);
  const subtotal = computeCartSubtotal(cart);

  const modalUnitTotal = useMemo(() => {
    if (!customizing) return 0;
    const variant = customizing.variants.find(
      (v) => v.id === selectedVariantId,
    );
    const base = variant
      ? Number(variant.price)
      : Number(customizing.basePrice);
    const allOptions = customizing.addonGroups.flatMap((g) => g.options);
    const addonsSum = selectedAddonIds.reduce((sum, id) => {
      const opt = allOptions.find((o) => o.id === id);
      return sum + (opt ? Number(opt.price) : 0);
    }, 0);
    return (base + addonsSum) * modalQty;
  }, [customizing, modalQty, selectedAddonIds, selectedVariantId]);

  const activeOrders = sessionOrders.filter(
    (o) => o.status !== "REJECTED" && o.status !== "CANCELLED",
  );

  return (
    <main className="min-h-screen w-full bg-neutral-50 pb-28">
      <header className="sticky top-0 z-20 border-b bg-white/95 backdrop-blur-md">
        <div className="flex w-full flex-col gap-2 px-4 py-2.5 sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:px-6 sm:py-3 lg:px-8">
          <div className="flex items-center justify-between gap-2 sm:min-w-0 sm:justify-start sm:gap-3">
            <RestoventLogo size="sm" />
            <div className="hidden h-7 w-px bg-neutral-200 sm:block" />
            <div className="hidden min-w-0 sm:block">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="truncate text-lg font-bold tracking-tight text-neutral-900">
                  {session ? session.restaurantName : restaurantSlug}
                </h1>
                {session && (
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-600" />
                    Table {session.tableNumber}
                    {session.groupCode ? ` Â· ${session.groupCode}` : ""}
                    {session.guestCount ? ` (${session.guestCount})` : ""}
                  </span>
                )}
              </div>
              {session && (
                <p className="truncate text-xs text-neutral-500">
                  {session.branchName}
                  {session.tableName ? ` Â· ${session.tableName}` : ""}
                </p>
              )}
            </div>

            {/* Mobile-only right actions on Row 1 */}
            <div className="flex shrink-0 items-center gap-1.5 sm:hidden">
              {session && (
                <>
                  {session.isGroupOwner && (
                    <button
                      type="button"
                      onClick={() => void openInviteModal()}
                      className="inline-flex h-8 items-center rounded-xl border border-[#001B56]/30 bg-[#EAF0FA] px-2 text-[11px] font-semibold text-[#001B56]"
                    >
                      Invite
                    </button>
                  )}
                  <Link
                    href={`/customer/${restaurantSlug}/bill`}
                    className="inline-flex h-8 items-center rounded-xl border border-neutral-300 bg-white px-2.5 text-xs font-semibold text-neutral-700"
                  >
                    Bill
                  </Link>
                  <Link
                    href={`/customer/${restaurantSlug}/cart`}
                    className="inline-flex h-8 items-center rounded-xl bg-neutral-900 px-2.5 text-xs font-semibold text-white"
                  >
                    Cart{totalCount > 0 ? ` (${totalCount})` : ""}
                  </Link>
                </>
              )}
              <ThemeToggle />
            </div>
          </div>

          {/* Mobile-only Row 2: Restaurant & Table info */}
          <div className="flex items-center justify-between gap-2 border-t pt-2 sm:hidden">
            <div className="min-w-0">
              <h1 className="truncate text-sm font-bold text-neutral-900">
                {session ? session.restaurantName : restaurantSlug}
              </h1>
              {session && (
                <p className="truncate text-[11px] text-neutral-500">
                  {session.branchName}
                  {session.tableName ? ` Â· ${session.tableName}` : ""}
                </p>
              )}
            </div>
            {session && (
              <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-600" />
                Table {session.tableNumber}
                {session.groupCode ? ` Â· ${session.groupCode}` : ""}
              </span>
            )}
          </div>

          {/* Desktop-only right actions */}
          <div className="hidden shrink-0 items-center gap-2 sm:flex">
            {session && (
              <>
                {session.isGroupOwner && (
                  <button
                    type="button"
                    onClick={() => void openInviteModal()}
                    className="inline-flex h-9 items-center rounded-xl border border-[#001B56]/30 bg-[#EAF0FA] px-3 text-xs font-semibold text-[#001B56] transition hover:bg-[#DCE6F7]"
                  >
                    Group Invite
                  </button>
                )}
                <Link
                  href={`/customer/${restaurantSlug}/bill`}
                  className="inline-flex h-9 items-center rounded-xl border border-neutral-300 bg-white px-3.5 text-xs font-semibold text-neutral-700 transition hover:bg-neutral-100"
                >
                  Bill
                </Link>
                <Link
                  href={`/customer/${restaurantSlug}/cart`}
                  className="inline-flex h-9 items-center rounded-xl bg-neutral-900 px-3.5 text-xs font-semibold text-white transition hover:bg-neutral-800"
                >
                  Cart{totalCount > 0 ? ` (${totalCount})` : ""}
                </Link>
              </>
            )}
            <ThemeToggle />
          </div>
        </div>
      </header>

      <div className="w-full px-4 py-5 sm:px-6 lg:px-8">
        {loading ? (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <div
                key={n}
                className="h-32 animate-pulse rounded-2xl border bg-white p-4"
              />
            ))}
          </div>
        ) : error ? (
          <div className="mx-auto max-w-lg rounded-2xl border border-red-200 bg-red-50 p-6 text-center text-sm text-red-700">
            <p className="text-base font-semibold">Unable to open table menu</p>
            <p className="mt-1.5 text-xs">{error}</p>
            <Link
              href="/"
              className="mt-4 inline-block rounded-xl border border-red-300 bg-white px-4 py-2 text-xs font-semibold text-red-700"
            >
              Back to Home
            </Link>
          </div>
        ) : tableChoice ? (
          <div className="mx-auto max-w-md rounded-2xl border border-[#E5EAF2] bg-white p-6 shadow-sm">
            <div className="border-b border-[#E5EAF2] pb-4 text-center">
              <span className="inline-block rounded-full bg-[#FFF1E5] px-3 py-1 text-[10px] font-bold uppercase tracking-widest text-[#9A4100]">
                {tableChoice.restaurantName} Â· Table {tableChoice.tableNumber}
              </span>
              <h2 className="mt-3 text-xl font-bold text-[#001B56]">
                Welcome to RESTOVENT
              </h2>
              <p className="mt-1 text-xs text-[#667085]">
                How would you like to order?
              </p>
              <div className="mt-3 inline-flex items-center gap-3 rounded-xl bg-[#F4F6FA] px-3.5 py-2 text-xs">
                <span className="font-semibold text-[#17243D]">
                  Available Seats: {tableChoice.availableSeats} /{" "}
                  {tableChoice.capacity}
                </span>
                {tableChoice.activeGroupCount > 0 && (
                  <span className="text-[#667085]">
                    Â· {tableChoice.activeGroupCount} active group
                    {tableChoice.activeGroupCount > 1 ? "s" : ""}
                  </span>
                )}
              </div>
            </div>

            {choiceError && (
              <div className="mt-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
                {choiceError}
              </div>
            )}

            <div className="mt-5 space-y-3">
              <button
                type="button"
                disabled={tableChoice.availableSeats <= 0}
                onClick={() => {
                  setChoiceError(null);
                  setChoiceMode(choiceMode === "start" ? "none" : "start");
                }}
                className={`w-full rounded-xl border p-4 text-left transition ${
                  choiceMode === "start"
                    ? "border-[#001B56] bg-[#EAF0FA]/60"
                    : "border-[#E5EAF2] bg-white hover:bg-[#F4F6FA]"
                } disabled:cursor-not-allowed disabled:opacity-50`}
              >
                <p className="text-sm font-bold text-[#001B56]">
                  Start a Separate Group
                </p>
                <p className="mt-0.5 text-xs text-[#667085]">
                  {tableChoice.availableSeats > 0
                    ? "Get your own independent orders, menu session, and separate bill."
                    : "Table is currently at full capacity."}
                </p>
              </button>

              {choiceMode === "start" && (
                <form
                  onSubmit={handleStartSeparateGroup}
                  className="space-y-3 rounded-xl border border-[#E5EAF2] bg-[#F4F6FA] p-4"
                >
                  <div>
                    <label className="block text-xs font-semibold text-[#17243D]">
                      Number of Guests (Max {tableChoice.availableSeats})
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={tableChoice.availableSeats}
                      value={guestCountInput}
                      onChange={(e) => setGuestCountInput(e.target.value)}
                      required
                      className="mt-1 w-full rounded-xl border border-[#E5EAF2] bg-white px-3 py-2 text-sm text-[#17243D]"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={
                      submittingChoice || tableChoice.availableSeats <= 0
                    }
                    className="w-full rounded-xl bg-[#001B56] py-2.5 text-xs font-semibold text-white transition hover:bg-[#0B2D70] disabled:opacity-60"
                  >
                    {submittingChoice
                      ? "Starting Group..."
                      : "Start Separate Group & View Menu"}
                  </button>
                </form>
              )}

              <button
                type="button"
                onClick={() => {
                  setChoiceError(null);
                  setChoiceMode(choiceMode === "join" ? "none" : "join");
                }}
                className={`w-full rounded-xl border p-4 text-left transition ${
                  choiceMode === "join"
                    ? "border-[#FF7E18] bg-[#FFF1E5]/50"
                    : "border-[#E5EAF2] bg-white hover:bg-[#F4F6FA]"
                }`}
              >
                <p className="text-sm font-bold text-[#17243D]">
                  Join an Existing Group
                </p>
                <p className="mt-0.5 text-xs text-[#667085]">
                  Enter the Group Invitation Code shared by your tablemates.
                </p>
              </button>

              {choiceMode === "join" && (
                <form
                  onSubmit={handleJoinExistingGroup}
                  className="space-y-3 rounded-xl border border-[#E5EAF2] bg-[#F4F6FA] p-4"
                >
                  <div>
                    <label className="block text-xs font-semibold text-[#17243D]">
                      Group Invitation Code / PIN
                    </label>
                    <input
                      type="text"
                      value={joinCodeInput}
                      onChange={(e) =>
                        setJoinCodeInput(e.target.value.toUpperCase())
                      }
                      placeholder="e.g. K7M9P2XQ"
                      required
                      className="mt-1 w-full rounded-xl border border-[#E5EAF2] bg-white px-3 py-2 font-mono text-sm uppercase tracking-wider text-[#17243D]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#17243D]">
                      Additional Seats Needed (0 if already counted)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={tableChoice.availableSeats}
                      value={additionalGuestsInput}
                      onChange={(e) => setAdditionalGuestsInput(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-[#E5EAF2] bg-white px-3 py-2 text-sm text-[#17243D]"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={submittingChoice || !joinCodeInput.trim()}
                    className="w-full rounded-xl bg-[#FF7E18] py-2.5 text-xs font-semibold text-white transition hover:bg-[#E06A0D] disabled:opacity-60"
                  >
                    {submittingChoice
                      ? "Verifying Code..."
                      : "Join Group & View Menu"}
                  </button>
                </form>
              )}
            </div>
          </div>
        ) : (
          <>
            {activeOrders.length > 0 && (
              <div className="mb-5 rounded-2xl border bg-white p-3.5 shadow-xs">
                <div className="mb-2 flex items-center justify-between">
                  <p className="text-xs font-semibold uppercase tracking-wider text-neutral-500">
                    Your Active Table Orders ({activeOrders.length})
                  </p>
                  <Link
                    href={`/customer/${restaurantSlug}/bill`}
                    className="text-xs font-semibold text-neutral-900 hover:underline"
                  >
                    View Table Bill â†’
                  </Link>
                </div>
                <div className="no-scrollbar flex gap-2 overflow-x-auto pb-0.5">
                  {activeOrders.map((o) => (
                    <Link
                      key={o.id}
                      href={`/customer/${restaurantSlug}/orders/${o.id}`}
                      className="flex shrink-0 items-center gap-2.5 rounded-xl border bg-neutral-50 px-3 py-2 text-xs transition hover:border-neutral-400"
                    >
                      <span className="font-semibold text-neutral-900">
                        {o.orderNumber}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                          o.status === "READY" || o.status === "SERVED"
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-amber-100 text-amber-800"
                        }`}
                      >
                        {o.status}
                      </span>
                      <span className="text-neutral-500">Track â†’</span>
                    </Link>
                  ))}
                </div>
              </div>
            )}

            <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center">
              <div className="relative flex-1">
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search dishes, ingredients, or categories..."
                  className="w-full rounded-xl border bg-white px-4 py-2.5 text-sm focus:border-neutral-900"
                />
              </div>
              <button
                type="button"
                onClick={() => setVegOnly((v) => !v)}
                className={`inline-flex shrink-0 items-center justify-center gap-2 rounded-xl border px-4 py-2.5 text-xs font-semibold transition ${
                  vegOnly
                    ? "border-emerald-600 bg-emerald-50 text-emerald-800"
                    : "bg-white text-neutral-700 hover:bg-neutral-50"
                }`}
              >
                <span className="h-2.5 w-2.5 rounded-full bg-emerald-600" />
                Veg Only
              </button>
            </div>

            <div className="no-scrollbar mb-6 flex gap-2 overflow-x-auto pb-1">
              <button
                type="button"
                onClick={() => setActiveCatId("")}
                className={`shrink-0 rounded-full px-4 py-1.5 text-xs font-semibold transition ${
                  activeCatId === ""
                    ? "bg-neutral-900 text-white shadow-xs"
                    : "border bg-white text-neutral-700 hover:bg-neutral-100"
                }`}
              >
                All Categories
              </button>
              {categories.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setActiveCatId(c.id)}
                  className={`shrink-0 rounded-full px-4 py-1.5 text-xs font-semibold transition ${
                    activeCatId === c.id
                      ? "bg-neutral-900 text-white shadow-xs"
                      : "border bg-white text-neutral-700 hover:bg-neutral-100"
                  }`}
                >
                  {c.name} ({c.items.length})
                </button>
              ))}
            </div>

            {filteredCategories.length === 0 ? (
              <div className="rounded-2xl border border-dashed bg-white p-10 text-center text-sm text-neutral-500">
                No available dishes match your filter.
              </div>
            ) : (
              <div className="space-y-5 sm:space-y-8">
                {filteredCategories.map((cat) => (
                  <section key={cat.id}>
                    <div className="mb-2 flex items-baseline justify-between sm:mb-3">
                      <div>
                        <h2 className="text-sm font-bold tracking-tight text-neutral-900 sm:text-lg">
                          {cat.name}
                        </h2>
                        {cat.description && (
                          <p className="text-[11px] text-neutral-500 sm:text-xs">
                            {cat.description}
                          </p>
                        )}
                      </div>
                      <span className="text-[11px] font-medium text-neutral-500 sm:text-xs">
                        {cat.items.length} item{cat.items.length > 1 ? "s" : ""}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 gap-2 md:grid-cols-2 md:gap-3">
                      {cat.items.map((item) => {
                        const hasOptions =
                          item.variants.length > 0 ||
                          item.addonGroups.length > 0;
                        const simpleLine = !hasOptions
                          ? cart.find((l) => l.lineKey === `${item.id}:base:`)
                          : undefined;
                        const itemCartQty = cart
                          .filter((l) => l.menuItemId === item.id)
                          .reduce((sum, l) => sum + l.quantity, 0);

                        return (
                          <div
                            key={item.id}
                            className="flex items-center justify-between gap-2 rounded-xl border border-[#E5EAF2] bg-white px-3 py-2.5 shadow-xs transition hover:border-neutral-300 hover:bg-neutral-50/70 sm:gap-3 sm:px-4 sm:py-3"
                          >
                            {/* Left: Image + Name / Est. Minutes / Other Details */}
                            <div className="flex min-w-0 flex-1 items-center gap-2.5 sm:gap-3.5">
                              {item.imageUrl ? (
                                <img
                                  src={item.imageUrl}
                                  alt={item.name}
                                  loading="lazy"
                                  className="h-12 w-12 shrink-0 rounded-lg border border-[#E5EAF2] object-cover sm:h-14 sm:w-14"
                                />
                              ) : (
                                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border border-dashed border-[#E5EAF2] bg-[#F4F6FA] text-[10px] font-semibold text-[#94A3B8] sm:h-14 sm:w-14">
                                  {item.name.slice(0, 2).toUpperCase()}
                                </div>
                              )}

                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-1.5">
                                  <VegMark
                                    isVeg={item.isVeg}
                                    label={item.foodLabel}
                                  />
                                  <h3 className="truncate text-xs font-semibold text-neutral-900 sm:text-sm">
                                    {item.name}
                                    {item.nameGu ? ` - ${item.nameGu}` : ""}
                                  </h3>
                                </div>

                                <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] text-neutral-500 sm:text-[11px]">
                                  {item.prepTimeMinutes && (
                                    <span className="font-medium text-neutral-600">
                                      ~{item.prepTimeMinutes} mins
                                    </span>
                                  )}
                                  {hasOptions && (
                                    <span className="text-[#001B56]">
                                      Customizable
                                      {itemCartQty > 0
                                        ? ` Â· ${itemCartQty} in cart`
                                        : ""}
                                    </span>
                                  )}
                                </div>

                                {item.description && (
                                  <p className="mt-0.5 line-clamp-1 text-[10px] text-neutral-500 sm:text-xs">
                                    {item.description}
                                  </p>
                                )}
                              </div>
                            </div>

                            {/* Right: Price | Add Button */}
                            <div className="flex shrink-0 items-center">
                              <div className="border-l border-[#E5EAF2] px-2.5 py-1 text-right sm:px-4">
                                <p className="text-xs font-bold tabular-nums text-neutral-900 sm:text-sm">
                                  â‚¹{item.basePrice}
                                </p>
                              </div>

                              <div className="border-l border-[#E5EAF2] pl-2.5 sm:pl-4">
                                {simpleLine ? (
                                  <div className="flex items-center gap-1.5 rounded-lg bg-neutral-900 px-2 py-1 text-[11px] font-bold text-white sm:gap-2 sm:rounded-xl sm:px-2.5 sm:text-xs">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        updateSimpleItemQty(item.id, -1)
                                      }
                                      className="px-1"
                                      aria-label="Decrease quantity"
                                    >
                                      âˆ’
                                    </button>
                                    <span className="min-w-3.5 text-center tabular-nums">
                                      {simpleLine.quantity}
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        updateSimpleItemQty(item.id, 1)
                                      }
                                      className="px-1"
                                      aria-label="Increase quantity"
                                    >
                                      +
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => openItemModal(item)}
                                    className="rounded-lg border border-[#001B56] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#001B56] transition hover:bg-[#001B56] hover:text-white sm:rounded-xl sm:px-3.5 sm:py-1.5 sm:text-xs"
                                  >
                                    + Add
                                  </button>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </section>
                ))}
              </div>
            )}
          </>
        )}
      </div>

      {totalCount > 0 && (
        <div className="fixed bottom-0 left-0 right-0 z-20 border-t bg-white/95 px-4 py-3 backdrop-blur-md sm:px-6 lg:px-8">
          <Link
            href={`/customer/${restaurantSlug}/cart`}
            className="mx-auto flex w-full max-w-3xl items-center justify-between rounded-2xl bg-neutral-900 px-5 py-3.5 text-sm font-semibold text-white shadow-md transition hover:bg-neutral-800"
          >
            <div className="flex items-center gap-3">
              <span className="rounded-lg bg-white/15 px-2.5 py-0.5 text-xs font-bold tabular-nums">
                {totalCount} item{totalCount > 1 ? "s" : ""}
              </span>
              <span className="tabular-nums">â‚¹{subtotal.toFixed(2)}</span>
            </div>
            <span>View Cart â†’</span>
          </Link>
        </div>
      )}

      {inviteModalOpen && session && (
        <div className="fixed inset-0 z-30 flex items-end justify-center bg-black/50 backdrop-blur-xs sm:items-center sm:p-4">
          <div className="w-full max-w-md rounded-t-3xl bg-white p-6 shadow-xl sm:rounded-2xl">
            <div className="flex items-start justify-between gap-3 border-b pb-3">
              <div>
                <h3 className="text-base font-bold text-[#001B56]">
                  Invite Friends to {session.groupCode ?? "Your Group"}
                </h3>
                <p className="text-xs text-[#667085]">
                  Table {session.tableNumber} Â· {session.guestCount ?? 1} guest
                  {(session.guestCount ?? 1) > 1 ? "s" : ""}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInviteModalOpen(false)}
                className="rounded-lg border px-2.5 py-1 text-xs font-medium text-neutral-600 hover:bg-neutral-100"
              >
                Close
              </button>
            </div>

            {latestInviteCode && (
              <div className="mt-4 rounded-xl border border-[#001B56]/20 bg-[#EAF0FA] p-4 text-center">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#001B56]">
                  Share Group PIN / Invitation Code
                </p>
                <p className="mt-1 font-mono text-2xl font-bold tracking-widest text-[#001B56]">
                  {latestInviteCode}
                </p>
                <p className="mt-1 text-[11px] text-[#667085]">
                  Ask your tablemates to scan the table QR and choose &ldquo;Join
                  an Existing Group&rdquo;.
                </p>
              </div>
            )}

            <div className="mt-4">
              <button
                type="button"
                disabled={inviteBusy}
                onClick={() => void handleCreateNewInvite()}
                className="w-full rounded-xl bg-[#001B56] py-2.5 text-xs font-semibold text-white hover:bg-[#0B2D70] disabled:opacity-60"
              >
                {inviteBusy ? "Updating..." : "Generate New Invitation Code"}
              </button>
            </div>

            {invitations.length > 0 && (
              <div className="mt-4 space-y-2 border-t pt-3">
                <p className="text-xs font-semibold text-[#667085]">
                  Active &amp; Recent Invitations
                </p>
                {invitations.map((inv) => (
                  <div
                    key={inv.id}
                    className="flex items-center justify-between rounded-xl border border-[#E5EAF2] px-3 py-2 text-xs"
                  >
                    <div>
                      <span
                        className={`font-semibold ${
                          inv.isActive ? "text-emerald-700" : "text-neutral-400"
                        }`}
                      >
                        {inv.isActive ? "Active" : "Revoked"}
                      </span>
                      <span className="ml-2 text-[#667085]">
                        Expires {new Date(inv.expiresAt).toLocaleTimeString()}
                      </span>
                    </div>
                    {inv.isActive && (
                      <button
                        type="button"
                        disabled={inviteBusy}
                        onClick={() => void handleRevokeInvite(inv.id)}
                        className="rounded-lg border border-red-200 px-2.5 py-1 text-[11px] font-semibold text-red-600 hover:bg-red-50"
                      >
                        Revoke
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {customizing && (
        <div className="fixed inset-0 z-30 flex items-end justify-center bg-black/50 backdrop-blur-xs sm:items-center sm:p-4">
          <div className="w-full max-w-lg rounded-t-3xl bg-white p-6 shadow-xl sm:rounded-2xl">
            <div className="flex items-start justify-between gap-3 border-b pb-4">
              <div>
                <div className="flex items-center gap-2">
                  <VegMark
                    isVeg={customizing.isVeg}
                    label={customizing.foodLabel}
                  />
                  <h3 className="text-lg font-bold text-neutral-900">
                    {customizing.name}
                  </h3>
                </div>
                {customizing.description && (
                  <p className="mt-1 text-xs text-neutral-500">
                    {customizing.description}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setCustomizing(null)}
                className="rounded-lg border px-2.5 py-1 text-xs font-medium text-neutral-600 hover:bg-neutral-100"
              >
                Close
              </button>
            </div>

            {modalError && (
              <p className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                {modalError}
              </p>
            )}

            <div className="mt-4 max-h-80 space-y-5 overflow-y-auto pr-1">
              {customizing.variants.length > 0 && (
                <div>
                  <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-neutral-500">
                    Select Variant
                  </p>
                  <div className="space-y-2">
                    {customizing.variants.map((v) => (
                      <label
                        key={v.id}
                        className={`flex cursor-pointer items-center justify-between rounded-xl border px-3.5 py-2.5 text-sm transition ${
                          selectedVariantId === v.id
                            ? "border-neutral-900 bg-neutral-50"
                            : "hover:bg-neutral-50"
                        }`}
                      >
                        <span className="flex items-center gap-2.5 font-medium">
                          <input
                            type="radio"
                            name="variant"
                            checked={selectedVariantId === v.id}
                            onChange={() => setSelectedVariantId(v.id)}
                          />
                          {v.name}
                        </span>
                        <span className="font-semibold tabular-nums">
                          â‚¹{v.price}
                        </span>
                      </label>
                    ))}
                  </div>
                </div>
              )}

              {customizing.addonGroups.map((g) => (
                <div key={g.id}>
                  <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-neutral-500">
                    {g.name} ({g.isRequired ? "Required" : "Optional"} Â· max{" "}
                    {g.maxSelections})
                  </p>
                  <div className="space-y-2">
                    {g.options.map((o) => {
                      const checked = selectedAddonIds.includes(o.id);
                      return (
                        <label
                          key={o.id}
                          className={`flex cursor-pointer items-center justify-between rounded-xl border px-3.5 py-2.5 text-sm transition ${
                            checked
                              ? "border-neutral-900 bg-neutral-50"
                              : "hover:bg-neutral-50"
                          }`}
                        >
                          <span className="flex items-center gap-2.5">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleAddon(o.id, g)}
                            />
                            {o.name}
                          </span>
                          <span className="font-medium tabular-nums text-neutral-600">
                            +â‚¹{o.price}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-5 flex items-center gap-3 border-t pt-4">
              <div className="flex items-center gap-2 rounded-xl border px-3 py-2 text-sm font-semibold">
                <button
                  type="button"
                  onClick={() => setModalQty((q) => Math.max(1, q - 1))}
                  className="px-1.5"
                >
                  âˆ’
                </button>
                <span className="min-w-5 text-center tabular-nums">
                  {modalQty}
                </span>
                <button
                  type="button"
                  onClick={() => setModalQty((q) => q + 1)}
                  className="px-1.5"
                >
                  +
                </button>
              </div>
              <button
                type="button"
                onClick={confirmCustomization}
                className="flex-1 rounded-xl bg-neutral-900 py-3 text-sm font-semibold text-white transition hover:bg-neutral-800"
              >
                Add to Cart Â· â‚¹{modalUnitTotal.toFixed(2)}
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}

export default function CustomerMenuPage() {
  return (
    <Suspense
      fallback={
        <div className="p-8 text-center text-sm text-neutral-500">
          Loading menu...
        </div>
      }
    >
      <CustomerMenuContent />
    </Suspense>
  );
}
