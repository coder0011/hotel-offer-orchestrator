import request from 'supertest';
import { app } from '../../src/server';
import * as clientModule from '../../src/temporal/client';
import { DeduplicatedHotel } from '../../src/types';

describe('Express API Integration Tests', () => {
  describe('GET / (Root Info)', () => {
    it('should return service overview and endpoint catalog', async () => {
      const res = await request(app).get('/');
      expect(res.status).toBe(200);
      expect(res.body.name).toBe('Hotel Offer Orchestrator API');
      expect(res.body.endpoints).toBeDefined();
    });
  });

  describe('Mock Supplier Routes', () => {
    it('should return Supplier A hotels for city=delhi', async () => {
      const res = await request(app).get('/supplierA/hotels?city=delhi');
      expect(res.status).toBe(200);
      expect(Array.isArray(res.body)).toBe(true);
      expect(res.body.length).toBeGreaterThan(0);
      expect(res.body[0]).toHaveProperty('hotelId');
      expect(res.body[0]).toHaveProperty('name');
      expect(res.body[0]).toHaveProperty('price');
      expect(res.body[0]).toHaveProperty('commissionPct');
    });

    it('should return Supplier B hotels for city=delhi', async () => {
      const res = await request(app).get('/supplierB/hotels?city=delhi');
      expect(res.status).toBe(200);
      expect(Array.isArray(res.body)).toBe(true);
      expect(res.body.length).toBeGreaterThan(0);
    });

    it('should return 400 when city is missing from supplier request', async () => {
      const res = await request(app).get('/supplierA/hotels');
      expect(res.status).toBe(400);
      expect(res.body.error).toContain('city');
    });

    it('should simulate failure when fail=true is passed', async () => {
      const res = await request(app).get('/supplierA/hotels?city=delhi&fail=true');
      expect(res.status).toBe(500);
      expect(res.body.error).toContain('Simulated Supplier A');
    });

    it('should return health for Supplier A and Supplier B', async () => {
      const resA = await request(app).get('/supplierA/health');
      expect(resA.status).toBe(200);
      expect(resA.body.status).toBe('healthy');

      const resB = await request(app).get('/supplierB/health');
      expect(resB.status).toBe(200);
      expect(resB.body.status).toBe('healthy');
    });
  });

  describe('GET /api/hotels (Hotel Offer Orchestration)', () => {
    it('should return 400 when city is missing', async () => {
      const res = await request(app).get('/api/hotels');
      expect(res.status).toBe(400);
      expect(res.body.error).toBe('Invalid query parameters');
    });

    it('should return 400 when minPrice > maxPrice', async () => {
      const res = await request(app).get('/api/hotels?city=delhi&minPrice=6000&maxPrice=5000');
      expect(res.status).toBe(400);
      expect(res.body.error).toBe('Invalid query parameters');
    });

    it('should return 400 for negative price parameters', async () => {
      const res = await request(app).get('/api/hotels?city=delhi&minPrice=-100');
      expect(res.status).toBe(400);
    });

    it('should return deduplicated hotels on successful query', async () => {
      const mockHotels: DeduplicatedHotel[] = [
        { name: 'Holtin', price: 5340, supplier: 'Supplier B', commissionPct: 20 },
        { name: 'Radison', price: 5900, supplier: 'Supplier A', commissionPct: 13 },
        { name: 'Taj Palace', price: 9500, supplier: 'Supplier A', commissionPct: 18 },
      ];

      const spy = jest
        .spyOn(clientModule, 'getOrFetchHotels')
        .mockResolvedValueOnce(mockHotels);

      const res = await request(app).get('/api/hotels?city=delhi');
      expect(res.status).toBe(200);
      expect(res.body).toEqual(mockHotels);
      expect(spy).toHaveBeenCalledWith('delhi', undefined, undefined);
    });

    it('should pass minPrice and maxPrice to orchestrator', async () => {
      const mockFiltered: DeduplicatedHotel[] = [
        { name: 'Holtin', price: 5340, supplier: 'Supplier B', commissionPct: 20 },
      ];

      const spy = jest
        .spyOn(clientModule, 'getOrFetchHotels')
        .mockResolvedValueOnce(mockFiltered);

      const res = await request(app).get(
        '/api/hotels?city=delhi&minPrice=5000&maxPrice=5500'
      );
      expect(res.status).toBe(200);
      expect(res.body).toEqual(mockFiltered);
      expect(spy).toHaveBeenCalledWith('delhi', 5000, 5500);
    });

    it('should return empty array when city has no hotel offers', async () => {
      const spy = jest
        .spyOn(clientModule, 'getOrFetchHotels')
        .mockResolvedValueOnce([]);

      const res = await request(app).get('/api/hotels?city=atlantis');
      expect(res.status).toBe(200);
      expect(res.body).toEqual([]);
    });

    it('should return 500 when orchestrator throws an error', async () => {
      jest
        .spyOn(clientModule, 'getOrFetchHotels')
        .mockRejectedValueOnce(new Error('Downstream supplier timeout'));

      const res = await request(app).get('/api/hotels?city=delhi');
      expect(res.status).toBe(500);
      expect(res.body.error).toBe('Failed to aggregate hotel offers');
      expect(res.body.message).toBe('Downstream supplier timeout');
    });
  });

  describe('GET /health (Diagnostic Health Check)', () => {
    it('should return health diagnostic structure', async () => {
      jest.spyOn(clientModule, 'checkTemporalHealth').mockResolvedValueOnce({
        status: 'connected',
        latencyMs: 5,
        endpoint: 'localhost:7233',
      });

      const res = await request(app).get('/health');
      expect([200, 503]).toContain(res.status);
      expect(res.body).toHaveProperty('status');
      expect(res.body).toHaveProperty('timestamp');
      expect(res.body).toHaveProperty('services');
      expect(res.body.services).toHaveProperty('supplierA');
      expect(res.body.services).toHaveProperty('supplierB');
      expect(res.body.services).toHaveProperty('redis');
      expect(res.body.services).toHaveProperty('temporal');
      expect(res.body.services.temporal.status).toBe('connected');
    });
  });
});
