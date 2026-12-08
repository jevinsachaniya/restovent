"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { ProtectedPortalShell } from "@/components/auth/ProtectedPortalShell";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { ApiError, apiFetch } from "@/lib/api";
import { MANAGER_NAV } from "@/lib/portal-nav";

const createTableSchema = z.object({
  branchId: z.string().min(1, "Select a branch"),
  tableNumber: z.string().min(1, "Table number is required"),
  name: z.string().optional(),
  capacity: z.coerce.number().int().min(1).default(4),
});

type CreateTableValues = z.input<typeof createTableSchema>;

interface BranchOption {
  id: string;
  name: string;
  code: string;
}

interface CreatedQrResult {
  tableNumber: string;
  qrScanUrl: string;
  qrCodeDataUrl: string;
}

export default function NewManagerTablePage() {
  const [branches, setBranches] = useState<BranchOption[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [createdQr, setCreatedQr] = useState<CreatedQrResult | null>(null);
  const [copiedUrl, setCopiedUrl] = useState(false);

  const {
    register,
    handleSubmit,
    reset,
    watch,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<CreateTableValues>({
    resolver: zodResolver(createTableSchema),
    defaultValues: { capacity: 4 },
  });

  useEffect(() => {
    apiFetch<BranchOption[]>("/manager/branches")
      .then((list) => {
        setBranches(list);
        if (list.length === 1) {
          setValue("branchId", list[0].id);
        }
      })
      .catch((err) => {
        setError(
          err instanceof ApiError ? err.message : "Failed to load branches",
        );
      });
  }, [setValue]);

  async function onCreate(raw: CreateTableValues) {
    setError(null);
    setCopiedUrl(false);
    const parsed = createTableSchema.parse(raw);
    try {
      const res = await apiFetch<{
        table: { id: string; tableNumber: string };
        qrScanUrl: string;
        qrCodeDataUrl: string;
      }>("/manager/tables", {
        method: "POST",
        body: JSON.stringify(parsed),
      });
      setCreatedQr({
        tableNumber: res.table.tableNumber,
        qrScanUrl: res.qrScanUrl,
        qrCodeDataUrl: res.qrCodeDataUrl,
      });
      reset({ branchId: parsed.branchId, capacity: 4 });
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Failed to create table",
      );
    }
  }

  async function handleCopyUrl(url: string) {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2000);
    } catch {
      // Ignore clipboard failure
    }
  }

  return (
    <ProtectedPortalShell
      title="Add New Table"
      subtitle="RESTOVENT Manager"
      requiredRole="RESTAURANT_MANAGER"
      loginPath="/manager/login"
      navLinks={MANAGER_NAV}
    >
      <div className="mb-4 flex items-center justify-between gap-3">
        <Link
          href="/manager/tables"
          className="inline-flex items-center rounded-xl border border-[#E5EAF2] bg-white px-3.5 py-2 text-xs font-semibold text-[#17243D] hover:bg-[#EAF0FA]"
        >
          ← Back to Tables &amp; QR
        </Link>
      </div>

      {error && (
        <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700">
          {error}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-2xl border border-[#E5EAF2] bg-white p-6 shadow-xs">
          <h2 className="text-lg font-bold text-[#001B56]">Table Details</h2>
          <p className="mt-0.5 text-xs text-[#667085]">
            Create a physical table and generate its permanent QR code.
          </p>

          <form onSubmit={handleSubmit(onCreate)} className="mt-4 space-y-4">
            <div>
              <label className="block text-xs font-semibold text-[#17243D]">
                Branch
              </label>
              <CustomSelect
                value={watch("branchId") ?? ""}
                onChange={(val) =>
                  setValue("branchId", val, { shouldValidate: true })
                }
                placeholder="Select branch..."
                options={branches.map((b) => ({
                  value: b.id,
                  label: `${b.name} (${b.code})`,
                }))}
                className="mt-1"
              />
              {errors.branchId && (
                <p className="mt-1 text-xs text-red-600">
                  {errors.branchId.message}
                </p>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#17243D]">
                Table Number
              </label>
              <input
                {...register("tableNumber")}
                placeholder="e.g. T-01"
                className="mt-1 w-full rounded-xl border border-[#E5EAF2] px-3 py-2 text-sm outline-none focus:border-[#001B56]"
              />
              {errors.tableNumber && (
                <p className="mt-1 text-xs text-red-600">
                  {errors.tableNumber.message}
                </p>
              )}
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-[#17243D]">
                  Label (optional)
                </label>
                <input
                  {...register("name")}
                  placeholder="Window Table"
                  className="mt-1 w-full rounded-xl border border-[#E5EAF2] px-3 py-2 text-sm outline-none focus:border-[#001B56]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#17243D]">
                  Capacity (Seats)
                </label>
                <input
                  type="number"
                  min={1}
                  {...register("capacity")}
                  className="mt-1 w-full rounded-xl border border-[#E5EAF2] px-3 py-2 text-sm outline-none focus:border-[#001B56]"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-2 pt-2">
              <button
                type="submit"
                disabled={isSubmitting}
                className="rounded-xl bg-[#001B56] px-5 py-2.5 text-xs font-semibold text-white transition hover:bg-[#0B2D70] disabled:opacity-60"
              >
                {isSubmitting ? "Creating..." : "Create Table & Generate QR"}
              </button>
              <Link
                href="/manager/tables"
                className="rounded-xl border border-[#E5EAF2] bg-white px-4 py-2.5 text-xs font-semibold text-[#17243D] hover:bg-[#EAF0FA]"
              >
                Cancel
              </Link>
            </div>
          </form>
        </section>

        {createdQr && (
          <section className="rounded-2xl border border-[#E5EAF2] bg-white p-6 text-center shadow-xs">
            <span className="inline-block rounded-full bg-emerald-100 px-3 py-1 text-[11px] font-semibold text-emerald-800">
              Table {createdQr.tableNumber} Created!
            </span>
            <h3 className="mt-2 text-sm font-bold text-[#17243D]">
              Printable Table QR Code
            </h3>
            <img
              src={createdQr.qrCodeDataUrl}
              alt="Table QR Code"
              className="mx-auto my-3 h-52 w-52 rounded-xl border border-[#E5EAF2] p-2"
            />
            <p className="break-all text-xs text-[#667085]">
              {createdQr.qrScanUrl}
            </p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              <button
                type="button"
                onClick={() => void handleCopyUrl(createdQr.qrScanUrl)}
                className="rounded-xl border border-[#E5EAF2] px-3 py-1.5 text-xs font-semibold hover:bg-[#EAF0FA]"
              >
                {copiedUrl ? "Copied!" : "Copy Link"}
              </button>
              <a
                href={createdQr.qrCodeDataUrl}
                download={`table-${createdQr.tableNumber}.png`}
                className="rounded-xl border border-[#E5EAF2] px-3 py-1.5 text-xs font-semibold hover:bg-[#EAF0FA]"
              >
                Download PNG
              </a>
              <Link
                href="/manager/tables"
                className="rounded-xl bg-[#001B56] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#0B2D70]"
              >
                View All Tables →
              </Link>
            </div>
          </section>
        )}
      </div>
    </ProtectedPortalShell>
  );
}
