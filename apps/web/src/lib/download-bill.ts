import { jsPDF } from "jspdf";

export interface PrintableBillItem {
  orderNumber?: string;
  itemName: string;
  variantName: string | null;
  quantity: number;
  lineTotal: string;
}

export interface PrintableTaxLine {
  name: string;
  rate: string;
  isInclusive: boolean;
  amount: string;
}

export interface PrintableBillData {
  billNumber: string;
  restaurantName?: string;
  ownerName?: string | null;
  phone?: string | null;
  email?: string | null;
  address?: string | null;
  tableLabel?: string;
  subtotal: string;
  discountAmount: string;
  serviceCharge: string;
  grandTotal: string;
  paidAmount: string;
  paymentStatus: string;
  createdAt?: string;
  taxBreakdown: PrintableTaxLine[];
  items: PrintableBillItem[];
}

export function aggregateBillItems<T extends PrintableBillItem>(
  items: T[],
): T[] {
  const map = new Map<string, { item: T; orderNumbers: Set<string> }>();
  for (const item of items) {
    const key = `${item.itemName.trim().toLowerCase()}:::${(item.variantName ?? "").trim().toLowerCase()}`;
    const existing = map.get(key);
    if (!existing) {
      const orderNumbers = new Set<string>();
      if (item.orderNumber) orderNumbers.add(item.orderNumber);
      map.set(key, {
        item: { ...item },
        orderNumbers,
      });
    } else {
      existing.item.quantity += item.quantity;
      existing.item.lineTotal = (
        Number(existing.item.lineTotal) + Number(item.lineTotal)
      ).toFixed(2);
      if (item.orderNumber) existing.orderNumbers.add(item.orderNumber);
    }
  }
  return Array.from(map.values()).map(({ item, orderNumbers }) => ({
    ...item,
    orderNumber:
      orderNumbers.size > 0
        ? Array.from(orderNumbers).join(", ")
        : item.orderNumber,
  }));
}

export function downloadBillReceipt(bill: PrintableBillData): void {
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 16;
  const contentWidth = pageWidth - margin * 2;
  let y = 16;

  const ensureSpace = (needed: number) => {
    if (y + needed > pageHeight - 18) {
      doc.addPage();
      y = 18;
    }
  };

  // Top Royal Navy header banner
  doc.setFillColor(0, 27, 86); // #001B56
  doc.roundedRect(margin, y, contentWidth, 26, 3, 3, "F");

  doc.setTextColor(255, 126, 24); // #FF7E18
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.text("RESTOVENT TAX INVOICE", margin + 6, y + 7);

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(15);
  doc.text(
    bill.restaurantName || "Restaurant Tax Invoice",
    margin + 6,
    y + 15,
  );

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  const issuedAt = bill.createdAt
    ? new Date(bill.createdAt).toLocaleString()
    : new Date().toLocaleString();
  doc.text(
    `${bill.billNumber}${bill.tableLabel ? `  |  ${bill.tableLabel}` : ""}  |  ${issuedAt}`,
    margin + 6,
    y + 21,
  );

  // PAID status pill on right of banner
  doc.setFillColor(22, 131, 74); // #16834A
  doc.roundedRect(pageWidth - margin - 26, y + 6, 21, 7, 2, 2, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  doc.text(bill.paymentStatus, pageWidth - margin - 15.5, y + 10.7, {
    align: "center",
  });

  y += 32;

  // Restaurant contact & owner details
  doc.setTextColor(23, 36, 61);
  doc.setFontSize(9.5);
  if (bill.address) {
    const addrLines = doc.splitTextToSize(
      `Address: ${bill.address}`,
      contentWidth,
    ) as string[];
    doc.text(addrLines, margin, y);
    y += addrLines.length * 4.5;
  }

  const contactParts: string[] = [];
  if (bill.ownerName) contactParts.push(`Owner: ${bill.ownerName}`);
  if (bill.phone) contactParts.push(`Phone: ${bill.phone}`);
  if (bill.email) contactParts.push(`Email: ${bill.email}`);
  if (contactParts.length > 0) {
    const contactLines = doc.splitTextToSize(
      contactParts.join("  |  "),
      contentWidth,
    ) as string[];
    doc.text(contactLines, margin, y);
    y += contactLines.length * 4.5;
  }

  y += 3;
  doc.setDrawColor(229, 234, 242);
  doc.line(margin, y, pageWidth - margin, y);
  y += 7;

  // Table Header
  doc.setFillColor(234, 240, 250); // #EAF0FA
  doc.rect(margin, y - 4.5, contentWidth, 8, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.setTextColor(0, 27, 86);
  doc.text("ITEM", margin + 3, y + 1);
  doc.text("QTY", pageWidth - margin - 42, y + 1, { align: "right" });
  doc.text("AMOUNT", pageWidth - margin - 3, y + 1, { align: "right" });
  y += 8;

  // Items
  const aggregatedItems = aggregateBillItems(bill.items);
  doc.setFont("helvetica", "normal");
  doc.setTextColor(23, 36, 61);
  for (const item of aggregatedItems) {
    ensureSpace(12);
    const label = `${item.itemName}${item.variantName ? ` (${item.variantName})` : ""}`;
    const wrapped = doc.splitTextToSize(label, contentWidth - 52) as string[];
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9.5);
    doc.text(wrapped, margin + 3, y);
    doc.text(String(item.quantity), pageWidth - margin - 42, y, {
      align: "right",
    });
    doc.text(`Rs. ${item.lineTotal}`, pageWidth - margin - 3, y, {
      align: "right",
    });

    y += wrapped.length * 4.5;
    if (item.orderNumber) {
      doc.setFont("helvetica", "normal");
      doc.setFontSize(8);
      doc.setTextColor(102, 112, 133);
      doc.text(`Order ${item.orderNumber}`, margin + 3, y);
      y += 4;
      doc.setTextColor(23, 36, 61);
    }

    doc.setDrawColor(229, 234, 242);
    doc.line(margin, y, pageWidth - margin, y);
    y += 5;
  }

  ensureSpace(45);
  y += 2;

  const drawSummaryRow = (
    label: string,
    val: string,
    bold = false,
    color: [number, number, number] = [23, 36, 61],
    fontSize = 9.5,
  ) => {
    doc.setFont("helvetica", bold ? "bold" : "normal");
    doc.setFontSize(fontSize);
    doc.setTextColor(...color);
    doc.text(label, margin + 3, y);
    doc.text(val, pageWidth - margin - 3, y, { align: "right" });
    y += 5.5;
  };

  drawSummaryRow("Subtotal", `Rs. ${bill.subtotal}`, false, [102, 112, 133]);

  if (Number(bill.discountAmount) > 0) {
    drawSummaryRow(
      "Discount",
      `- Rs. ${bill.discountAmount}`,
      false,
      [22, 131, 74],
    );
  }
  if (Number(bill.serviceCharge) > 0) {
    drawSummaryRow(
      "Service Charge",
      `Rs. ${bill.serviceCharge}`,
      false,
      [102, 112, 133],
    );
  }
  for (const t of bill.taxBreakdown) {
    drawSummaryRow(
      `${t.name} (${t.rate}%${t.isInclusive ? " incl." : ""})`,
      `Rs. ${t.amount}`,
      false,
      [102, 112, 133],
      8.5,
    );
  }

  y += 1;
  doc.setDrawColor(0, 27, 86);
  doc.line(margin, y, pageWidth - margin, y);
  y += 6;

  drawSummaryRow(
    "Grand Total",
    `Rs. ${bill.grandTotal}`,
    true,
    [0, 27, 86],
    12,
  );
  drawSummaryRow(
    "Paid Amount",
    `Rs. ${bill.paidAmount}`,
    true,
    [22, 131, 74],
    10,
  );

  y += 6;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(102, 112, 133);
  doc.text(
    "Thank you for dining with us  |  Powered by RESTOVENT",
    pageWidth / 2,
    y,
    { align: "center" },
  );

  doc.save(`RESTOVENT-${bill.billNumber}.pdf`);
}
