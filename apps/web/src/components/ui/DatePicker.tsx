"use client";

import { Calendar, ChevronLeft, ChevronRight, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

interface DatePickerProps {
  value: string; // YYYY-MM-DD or ""
  onChange: (nextValue: string) => void;
  placeholder: string;
  align?: "left" | "right";
}

const WEEKDAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];
const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

function formatDisplayDate(iso: string): string {
  const parts = iso.split("-");
  if (parts.length !== 3) return iso;
  const year = Number(parts[0]);
  const monthIdx = Number(parts[1]) - 1;
  const day = Number(parts[2]);
  const monthShort = MONTHS[monthIdx]?.slice(0, 3) ?? "";
  return `${String(day).padStart(2, "0")} ${monthShort} ${year}`;
}

function toIso(year: number, month: number, day: number): string {
  return `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function DatePicker({
  value,
  onChange,
  placeholder,
  align = "left",
}: DatePickerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);

  const initialView = useMemo(() => {
    if (value) {
      const [y, m] = value.split("-").map(Number);
      if (y && m) return { year: y, month: m - 1 };
    }
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  }, [value]);

  const [viewYear, setViewYear] = useState(initialView.year);
  const [viewMonth, setViewMonth] = useState(initialView.month);

  useEffect(() => {
    if (open) {
      setViewYear(initialView.year);
      setViewMonth(initialView.month);
    }
  }, [open, initialView.year, initialView.month]);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    }
    if (open) {
      document.addEventListener("mousedown", handleOutside);
    }
    return () => document.removeEventListener("mousedown", handleOutside);
  }, [open]);

  const todayIso = useMemo(() => {
    const n = new Date();
    return toIso(n.getFullYear(), n.getMonth(), n.getDate());
  }, []);

  const days = useMemo(() => {
    const firstWeekday = new Date(viewYear, viewMonth, 1).getDay();
    const totalDays = new Date(viewYear, viewMonth + 1, 0).getDate();
    const cells: (number | null)[] = [];
    for (let i = 0; i < firstWeekday; i++) cells.push(null);
    for (let d = 1; d <= totalDays; d++) cells.push(d);
    return cells;
  }, [viewYear, viewMonth]);

  function prevMonth() {
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  }

  function nextMonth() {
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  }

  return (
    <div ref={containerRef} className="relative inline-block">
      <div className="flex items-center rounded-xl border border-[#E5EAF2] bg-white transition hover:border-[#001B56] focus-within:border-[#001B56] focus-within:ring-2 focus-within:ring-[#001B56]/15">
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-label={placeholder}
          className="flex h-9 items-center gap-2 px-3 text-xs font-medium text-[#17243D]"
        >
          <Calendar className="h-3.5 w-3.5 shrink-0 text-[#001B56]" />
          <span
            className={`whitespace-nowrap ${
              value ? "font-semibold text-[#17243D]" : "text-[#667085]"
            }`}
          >
            {value ? formatDisplayDate(value) : placeholder}
          </span>
        </button>
        {value && (
          <button
            type="button"
            onClick={() => {
              onChange("");
              setOpen(false);
            }}
            aria-label={`Clear ${placeholder}`}
            className="mr-1.5 rounded-md p-1 text-[#667085] hover:bg-[#EAF0FA] hover:text-[#001B56]"
          >
            <X className="h-3 w-3" />
          </button>
        )}
      </div>

      {open && (
        <div
          className={`absolute z-30 mt-2 w-72 rounded-2xl border border-[#E5EAF2] bg-white p-3.5 shadow-lg ${
            align === "right" ? "right-0" : "left-0"
          }`}
        >
          {/* Calendar Header */}
          <div className="mb-3 flex items-center justify-between">
            <button
              type="button"
              onClick={prevMonth}
              aria-label="Previous month"
              className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-[#E5EAF2] text-[#17243D] hover:bg-[#EAF0FA]"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="text-xs font-bold text-[#17243D]">
              {MONTHS[viewMonth]} {viewYear}
            </span>
            <button
              type="button"
              onClick={nextMonth}
              aria-label="Next month"
              className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-[#E5EAF2] text-[#17243D] hover:bg-[#EAF0FA]"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          {/* Weekday Headers */}
          <div className="mb-1.5 grid grid-cols-7 text-center text-[10px] font-semibold uppercase tracking-wider text-[#667085]">
            {WEEKDAYS.map((w) => (
              <span key={w} className="py-1">
                {w}
              </span>
            ))}
          </div>

          {/* Days Grid */}
          <div className="grid grid-cols-7 gap-1 text-center text-xs">
            {days.map((day, idx) => {
              if (!day) return <span key={`empty-${idx}`} />;
              const iso = toIso(viewYear, viewMonth, day);
              const isSelected = value === iso;
              const isToday = iso === todayIso;
              return (
                <button
                  key={iso}
                  type="button"
                  onClick={() => {
                    onChange(iso);
                    setOpen(false);
                  }}
                  className={`flex h-8 w-full items-center justify-center rounded-lg font-medium transition ${
                    isSelected
                      ? "bg-[#001B56] font-bold text-white"
                      : isToday
                        ? "border border-[#FF7E18]/50 bg-[#FFF1E5] font-semibold text-[#9A4100] hover:bg-[#FF7E18] hover:text-white"
                        : "text-[#17243D] hover:bg-[#EAF0FA]"
                  }`}
                >
                  {day}
                </button>
              );
            })}
          </div>

          {/* Footer Quick Actions */}
          <div className="mt-3 flex items-center justify-between border-t border-[#E5EAF2] pt-2.5 text-xs">
            <button
              type="button"
              onClick={() => {
                onChange(todayIso);
                setOpen(false);
              }}
              className="font-semibold text-[#001B56] hover:underline"
            >
              Today
            </button>
            <button
              type="button"
              onClick={() => {
                onChange("");
                setOpen(false);
              }}
              className="font-medium text-[#667085] hover:text-[#17243D]"
            >
              Clear
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
