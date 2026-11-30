import { deduplicateHotels } from '../../src/services/deduplicator';
import { SupplierHotel } from '../../src/types';

describe('Deduplicator Service', () => {
  const supplierAOffers: SupplierHotel[] = [
    {
      hotelId: 'A-1',
      name: 'Holtin',
      price: 6000,
      city: 'delhi',
      commissionPct: 10,
    },
    {
      hotelId: 'A-2',
      name: 'Radison',
      price: 5900,
      city: 'delhi',
      commissionPct: 13,
    },
    {
      hotelId: 'A-3',
      name: 'Taj Palace',
      price: 9500,
      city: 'delhi',
      commissionPct: 18,
    },
  ];

  const supplierBOffers: SupplierHotel[] = [
    {
      hotelId: 'B-1',
      name: 'Holtin',
      price: 5340,
      city: 'delhi',
      commissionPct: 20,
    },
    {
      hotelId: 'B-2',
      name: 'Radison',
      price: 6400,
      city: 'delhi',
      commissionPct: 15,
    },
    {
      hotelId: 'B-3',
      name: 'The Grand Oberoi',
      price: 11000,
      city: 'delhi',
      commissionPct: 22,
    },
  ];

  it('should select Supplier B when it has the lower price (Holtin)', () => {
    const results = deduplicateHotels(supplierAOffers, supplierBOffers);
    const holtin = results.find((h) => h.name.toLowerCase() === 'holtin');

    expect(holtin).toBeDefined();
    expect(holtin?.price).toBe(5340);
    expect(holtin?.supplier).toBe('Supplier B');
    expect(holtin?.commissionPct).toBe(20);
  });

  it('should select Supplier A when it has the lower price (Radison)', () => {
    const results = deduplicateHotels(supplierAOffers, supplierBOffers);
    const radison = results.find((h) => h.name.toLowerCase() === 'radison');

    expect(radison).toBeDefined();
    expect(radison?.price).toBe(5900);
    expect(radison?.supplier).toBe('Supplier A');
    expect(radison?.commissionPct).toBe(13);
  });

  it('should preserve hotels unique to Supplier A (Taj Palace)', () => {
    const results = deduplicateHotels(supplierAOffers, supplierBOffers);
    const taj = results.find((h) => h.name.toLowerCase() === 'taj palace');

    expect(taj).toBeDefined();
    expect(taj?.price).toBe(9500);
    expect(taj?.supplier).toBe('Supplier A');
    expect(taj?.commissionPct).toBe(18);
  });

  it('should preserve hotels unique to Supplier B (The Grand Oberoi)', () => {
    const results = deduplicateHotels(supplierAOffers, supplierBOffers);
    const oberoi = results.find((h) => h.name.toLowerCase() === 'the grand oberoi');

    expect(oberoi).toBeDefined();
    expect(oberoi?.price).toBe(11000);
    expect(oberoi?.supplier).toBe('Supplier B');
    expect(oberoi?.commissionPct).toBe(22);
  });

  it('should normalize hotel names case-insensitively and trim spaces', () => {
    const listA: SupplierHotel[] = [
      { hotelId: '1', name: '  Grand Hotel  ', price: 5000, city: 'delhi', commissionPct: 10 },
    ];
    const listB: SupplierHotel[] = [
      { hotelId: '2', name: 'grand hotel', price: 4500, city: 'delhi', commissionPct: 12 },
    ];

    const results = deduplicateHotels(listA, listB);
    expect(results).toHaveLength(1);
    expect(results[0].price).toBe(4500);
    expect(results[0].supplier).toBe('Supplier B');
  });

  it('should choose higher commission percentage if prices are identical', () => {
    const listA: SupplierHotel[] = [
      { hotelId: '1', name: 'Identical Hotel', price: 5000, city: 'delhi', commissionPct: 10 },
    ];
    const listB: SupplierHotel[] = [
      { hotelId: '2', name: 'Identical Hotel', price: 5000, city: 'delhi', commissionPct: 15 },
    ];

    const results = deduplicateHotels(listA, listB);
    expect(results).toHaveLength(1);
    expect(results[0].supplier).toBe('Supplier B');
    expect(results[0].commissionPct).toBe(15);
  });

  it('should return results sorted ascending by price', () => {
    const results = deduplicateHotels(supplierAOffers, supplierBOffers);
    for (let i = 0; i < results.length - 1; i++) {
      expect(results[i].price).toBeLessThanOrEqual(results[i + 1].price);
    }
  });

  it('should handle one empty supplier list gracefully', () => {
    const results = deduplicateHotels(supplierAOffers, []);
    expect(results).toHaveLength(3);
    expect(results.every((h) => h.supplier === 'Supplier A')).toBe(true);
  });

  it('should handle both supplier lists being empty', () => {
    const results = deduplicateHotels([], []);
    expect(results).toEqual([]);
  });
});
