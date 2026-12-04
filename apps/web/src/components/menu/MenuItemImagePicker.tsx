"use client";

import { ImagePlus, Trash2, Upload } from "lucide-react";
import { useRef, useState } from "react";

interface MenuItemImagePickerProps {
  value: string;
  onChange: (value: string) => void;
}

function resizeImageToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Failed to read image file"));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("Invalid image file"));
      img.onload = () => {
        const maxSide = 480;
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          reject(new Error("Canvas not supported"));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL("image/jpeg", 0.8);
        resolve(dataUrl);
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export function MenuItemImagePicker({
  value,
  onChange,
}: MenuItemImagePickerProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [processing, setProcessing] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setProcessing(true);
    setLocalError(null);
    try {
      const compressed = await resizeImageToDataUrl(file);
      onChange(compressed);
    } catch (err) {
      setLocalError(
        err instanceof Error ? err.message : "Could not process image",
      );
    } finally {
      setProcessing(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  return (
    <div className="space-y-2">
      <label className="block text-xs font-semibold uppercase tracking-wider text-[#667085]">
        Dish Image (Optional)
      </label>
      <div className="flex flex-wrap items-center gap-4 rounded-xl border border-[#E5EAF2] bg-[#F4F6FA] p-3">
        {value ? (
          <img
            src={value}
            alt="Dish preview"
            className="h-20 w-20 shrink-0 rounded-xl border border-[#E5EAF2] bg-white object-cover"
          />
        ) : (
          <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-xl border border-dashed border-[#CBD5E1] bg-white text-[#94A3B8]">
            <ImagePlus className="h-6 w-6" />
          </div>
        )}

        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={inputRef}
              type="file"
              accept="image/*"
              onChange={handleFileChange}
              className="hidden"
            />
            <button
              type="button"
              disabled={processing}
              onClick={() => inputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#001B56] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#0B2D70] disabled:opacity-60"
            >
              <Upload className="h-3.5 w-3.5" />
              {processing ? "Processing..." : "Upload Photo"}
            </button>
            {value && (
              <button
                type="button"
                onClick={() => onChange("")}
                className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Remove
              </button>
            )}
          </div>
          <input
            type="text"
            value={value.startsWith("data:") ? "" : value}
            onChange={(e) => onChange(e.target.value)}
            placeholder={
              value.startsWith("data:")
                ? "Uploaded photo ready (or paste an image URL to replace)"
                : "Or paste image URL (https://...)"
            }
            className="w-full rounded-lg border border-[#E5EAF2] bg-white px-3 py-1.5 text-xs text-[#17243D] outline-none focus:border-[#001B56]"
          />
          {localError && <p className="text-xs text-red-600">{localError}</p>}
        </div>
      </div>
    </div>
  );
}
