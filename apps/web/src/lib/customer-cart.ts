export interface CartAddon {
  id: string;
  name: string;
  price: number;
}

export interface CartLine {
  lineKey: string;
  menuItemId: string;
  name: string;
  variantId?: string;
  variantName?: string;
  unitBasePrice: number;
  addons: CartAddon[];
  quantity: number;
  specialInstructions?: string;
}

function getStorageKey(sessionId: string): string {
  return `rv_cart_${sessionId}`;
}

export function loadCart(sessionId: string): CartLine[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(getStorageKey(sessionId));
    return raw ? (JSON.parse(raw) as CartLine[]) : [];
  } catch {
    return [];
  }
}

export function saveCart(sessionId: string, lines: CartLine[]): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(getStorageKey(sessionId), JSON.stringify(lines));
}

export function clearCart(sessionId: string): void {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(getStorageKey(sessionId));
}

export function computeLineUnitPrice(line: CartLine): number {
  const addonsSum = line.addons.reduce((acc, a) => acc + a.price, 0);
  return line.unitBasePrice + addonsSum;
}

export function computeCartSubtotal(lines: CartLine[]): number {
  return lines.reduce(
    (acc, line) => acc + computeLineUnitPrice(line) * line.quantity,
    0,
  );
}
