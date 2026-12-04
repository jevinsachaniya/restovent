"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const MENU_TABS = [
  { label: "Menu Preview", href: "/manager/menu" },
  { label: "Manage Categories", href: "/manager/menu/categories" },
  { label: "Manage Menu Items", href: "/manager/menu/items" },
  { label: "+ Add Menu Item", href: "/manager/menu/items/new" },
];

export function MenuSectionTabs() {
  const pathname = usePathname();

  return (
    <div className="mb-5 flex flex-wrap gap-2">
      {MENU_TABS.map((tab) => {
        const isActive =
          tab.href === "/manager/menu/items"
            ? pathname === "/manager/menu/items" ||
              (pathname.startsWith("/manager/menu/items/") &&
                pathname !== "/manager/menu/items/new")
            : pathname === tab.href;

        return (
          <Link
            key={tab.href}
            href={tab.href}
            className={`rounded-xl px-4 py-2 text-xs font-semibold transition sm:text-sm ${
              isActive
                ? "bg-[#001B56] text-white shadow-xs"
                : "border border-[#E5EAF2] bg-white text-[#17243D] hover:bg-[#EAF0FA]"
            }`}
          >
            {tab.label}
          </Link>
        );
      })}
    </div>
  );
}
