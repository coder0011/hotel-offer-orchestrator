import { Router, Request, Response } from 'express';
import axios from 'axios';
import { getRedisService } from '../services/redisService';
import { checkTemporalHealth } from '../temporal/client';
import { HealthResponse, ServiceHealth } from '../types';

export const healthRouter = Router();

async function probeSupplier(url: string, name: string): Promise<ServiceHealth> {
  const start = Date.now();
  try {
    const res = await axios.get(url, { timeout: 3000 });
    const latencyMs = Date.now() - start;
    if (res.status === 200 && res.data.status === 'healthy') {
      return { status: 'healthy', latencyMs, endpoint: url };
    }
    return { status: 'unhealthy', latencyMs, endpoint: url, error: `Status ${res.status}` };
  } catch (err: any) {
    return {
      status: 'unhealthy',
      endpoint: url,
      latencyMs: Date.now() - start,
      error: err.message || `Cannot connect to ${name}`,
    };
  }
}

async function probeRedis(): Promise<ServiceHealth> {
  try {
    const latencyMs = await getRedisService().ping();
    return { status: 'connected', latencyMs };
  } catch (err: any) {
    return { status: 'disconnected', error: err.message || 'Redis ping failed' };
  }
}

// GET /health
healthRouter.get('/health', async (_req: Request, res: Response) => {
  const port = process.env.PORT || '3000';
  const urlA = (
    process.env.SUPPLIER_A_URL || `http://localhost:${port}/supplierA/hotels`
  ).replace(/\/hotels$/, '/health');
  const urlB = (
    process.env.SUPPLIER_B_URL || `http://localhost:${port}/supplierB/hotels`
  ).replace(/\/hotels$/, '/health');

  const [supplierA, supplierB, redis, temporal] = await Promise.all([
    probeSupplier(urlA, 'Supplier A'),
    probeSupplier(urlB, 'Supplier B'),
    probeRedis(),
    checkTemporalHealth(),
  ]);

  // If Redis or both suppliers are down, we cannot serve offers -> 503
  const anySupplierUp = supplierA.status === 'healthy' || supplierB.status === 'healthy';
  const redisUp = redis.status === 'connected';

  let overall: 'healthy' | 'degraded' | 'unhealthy' = 'healthy';
  if (!redisUp || !anySupplierUp) {
    overall = 'unhealthy';
  } else if (
    supplierA.status !== 'healthy' ||
    supplierB.status !== 'healthy' ||
    temporal.status !== 'connected'
  ) {
    overall = 'degraded';
  }

  const payload: HealthResponse = {
    status: overall,
    timestamp: new Date().toISOString(),
    services: { supplierA, supplierB, redis, temporal },
  };

  return res.status(overall === 'unhealthy' ? 503 : 200).json(payload);
});
