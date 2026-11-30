import { Connection, Client } from '@temporalio/client';
import { aggregateHotelsWorkflow, WorkflowOptions } from './workflows';
import { getRedisService } from '../services/redisService';
import { DeduplicatedHotel, ServiceHealth } from '../types';
import * as activities from './activities';
import { deduplicateHotels } from '../services/deduplicator';

let clientInstance: Client | null = null;
let connectionInstance: Connection | null = null;

export async function getTemporalClient(): Promise<Client> {
  if (clientInstance) return clientInstance;

  const address = process.env.TEMPORAL_ADDRESS || 'localhost:7233';
  connectionInstance = await Connection.connect({ address });
  clientInstance = new Client({ connection: connectionInstance });
  return clientInstance;
}

export async function checkTemporalHealth(timeoutMs = 1500): Promise<ServiceHealth> {
  const address = process.env.TEMPORAL_ADDRESS || 'localhost:7233';
  const start = Date.now();
  try {
    const connPromise = connectionInstance
      ? Promise.resolve(connectionInstance)
      : Connection.connect({ address, connectTimeout: `${timeoutMs}ms` });

    const timeout = new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error('Connection timeout')), timeoutMs)
    );

    const conn = await Promise.race([connPromise, timeout]);
    await Promise.race([conn.healthService.check({}), timeout]);

    return { status: 'connected', latencyMs: Date.now() - start, endpoint: address };
  } catch (err: any) {
    return {
      status: 'disconnected',
      endpoint: address,
      latencyMs: Date.now() - start,
      error: err.message || 'Cannot reach Temporal server',
    };
  }
}

// Fallback used during local testing when running without Temporal Server
async function executeDirectFallback(
  city: string,
  options?: WorkflowOptions
): Promise<DeduplicatedHotel[]> {
  const [resA, resB] = await Promise.allSettled([
    activities.fetchSupplierA(city, options?.supplierAUrl),
    activities.fetchSupplierB(city, options?.supplierBUrl),
  ]);

  const hotelsA = resA.status === 'fulfilled' ? resA.value : [];
  const hotelsB = resB.status === 'fulfilled' ? resB.value : [];

  if (resA.status === 'rejected' && resB.status === 'rejected') {
    throw new Error(`Both suppliers down for "${city}" in direct fallback`);
  }

  const deduplicated = deduplicateHotels(hotelsA, hotelsB);
  await getRedisService().saveHotels(city, deduplicated);
  return deduplicated;
}

export async function orchestrateHotelAggregation(
  city: string,
  options?: WorkflowOptions
): Promise<DeduplicatedHotel[]> {
  const taskQueue = process.env.TEMPORAL_TASK_QUEUE || 'hotel-offer-tasks';
  const workflowId = `aggregate-hotels-${city.toLowerCase()}-${Date.now()}`;

  try {
    const client = await getTemporalClient();
    const handle = await client.workflow.start(aggregateHotelsWorkflow, {
      args: [city, options],
      taskQueue,
      workflowId,
    });
    return await handle.result();
  } catch {
    // Graceful fallback to running activities directly
    return await executeDirectFallback(city, options);
  }
}

// Main query entry point: checks Redis cache first; if missing, aggregates -> then slices Redis ZSET
export async function getOrFetchHotels(
  city: string,
  minPrice?: number,
  maxPrice?: number
): Promise<DeduplicatedHotel[]> {
  const redis = getRedisService();
  const cached = await redis.hasCachedHotels(city);

  if (!cached) {
    await orchestrateHotelAggregation(city);
  }

  // Slice inside Redis using the Sorted Set
  return await redis.getHotelsByPrice(city, minPrice, maxPrice);
}
