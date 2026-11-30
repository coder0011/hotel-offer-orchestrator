import { SupplierHotel, DeduplicatedHotel } from '../types';

// Merges offers from both suppliers, keeping the cheapest rate when names collide.
export function deduplicateHotels(
  supplierAHotels: SupplierHotel[],
  supplierBHotels: SupplierHotel[]
): DeduplicatedHotel[] {
  const merged = new Map<string, DeduplicatedHotel>();

  // Seed with Supplier A
  for (const hotel of supplierAHotels) {
    const key = hotel.name.trim().toLowerCase();
    merged.set(key, {
      name: hotel.name.trim(),
      price: hotel.price,
      supplier: 'Supplier A',
      commissionPct: hotel.commissionPct,
    });
  }

  // Compare against Supplier B: replace if cheaper (or same price with higher commission)
  for (const hotel of supplierBHotels) {
    const key = hotel.name.trim().toLowerCase();
    const existing = merged.get(key);

    if (!existing) {
      merged.set(key, {
        name: hotel.name.trim(),
        price: hotel.price,
        supplier: 'Supplier B',
        commissionPct: hotel.commissionPct,
      });
      continue;
    }

    const isCheaper = hotel.price < existing.price;
    const samePriceBetterCommission =
      hotel.price === existing.price && hotel.commissionPct > existing.commissionPct;

    if (isCheaper || samePriceBetterCommission) {
      merged.set(key, {
        name: existing.name, // retain original casing
        price: hotel.price,
        supplier: 'Supplier B',
        commissionPct: hotel.commissionPct,
      });
    }
  }

  // Return sorted cheapest first
  return Array.from(merged.values()).sort(
    (a, b) => a.price - b.price || a.name.localeCompare(b.name)
  );
}
