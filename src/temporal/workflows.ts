import { proxyActivities, log } from '@temporalio/workflow';
import type * as activities from './activities';
import { DeduplicatedHotel } from '../types';
import { deduplicateHotels } from '../services/deduplicator';

const { fetchSupplierA, fetchSupplierB, saveHotelsToRedis } = proxyActivities<typeof activities>({
  startToCloseTimeout: '10s',
  retry: {
    initialInterval: '500ms',
    maximumAttempts: 3,
    backoffCoefficient: 2,
    nonRetryableErrorTypes: ['BadRequestError'],
  },
});

export interface WorkflowOptions {
  supplierAUrl?: string;
  supplierBUrl?: string;
}

export async function aggregateHotelsWorkflow(
  city: string,
  options?: WorkflowOptions
): Promise<DeduplicatedHotel[]> {
  log.info(`Fetching offers for ${city}`);

  // Query suppliers concurrently. If one fails, we still deliver the other's offers.
  const [resA, resB] = await Promise.allSettled([
    fetchSupplierA(city, options?.supplierAUrl),
    fetchSupplierB(city, options?.supplierBUrl),
  ]);

  const hotelsA = resA.status === 'fulfilled' ? resA.value : [];
  const hotelsB = resB.status === 'fulfilled' ? resB.value : [];

  if (resA.status === 'rejected') {
    log.warn(`Supplier A failed for ${city}: ${resA.reason}`);
  }
  if (resB.status === 'rejected') {
    log.warn(`Supplier B failed for ${city}: ${resB.reason}`);
  }

  // Only fail workflow if both suppliers are down
  if (resA.status === 'rejected' && resB.status === 'rejected') {
    throw new Error(`Both suppliers failed for city "${city}"`);
  }

  const deduplicated = deduplicateHotels(hotelsA, hotelsB);

  // Cache in Redis ZSET
  await saveHotelsToRedis(city, deduplicated);

  return deduplicated;
}
