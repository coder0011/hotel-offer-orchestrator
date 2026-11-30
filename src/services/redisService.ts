import Redis, { RedisOptions } from 'ioredis';
import { DeduplicatedHotel } from '../types';

export class RedisService {
  private client: Redis;
  private readonly defaultTtl: number;

  constructor(redisUrlOrClient?: string | Redis, options?: RedisOptions) {
    this.defaultTtl = parseInt(process.env.CACHE_TTL_SECONDS || '300', 10);

    if (redisUrlOrClient && typeof redisUrlOrClient !== 'string') {
      this.client = redisUrlOrClient;
      return;
    }

    const url =
      (typeof redisUrlOrClient === 'string' ? redisUrlOrClient : undefined) ||
      process.env.REDIS_URL ||
      'redis://localhost:6379';

    this.client = new Redis(url, {
      lazyConnect: true,
      maxRetriesPerRequest: 2,
      retryStrategy: (times) => (times > 3 ? null : Math.min(times * 100, 1000)),
      ...options,
    });

    // Avoid uncaught errors bubbling up when Redis is starting or down
    this.client.on('error', () => {});
  }

  public getClient(): Redis {
    return this.client;
  }

  private keyFor(city: string): string {
    return `hotels:${city.trim().toLowerCase()}`;
  }

  private emptyKeyFor(city: string): string {
    return `hotels:${city.trim().toLowerCase()}:empty`;
  }

  // Quick existence check across data and empty-city markers
  public async hasCachedHotels(city: string): Promise<boolean> {
    const [hasData, hasEmptyMarker] = await Promise.all([
      this.client.exists(this.keyFor(city)),
      this.client.exists(this.emptyKeyFor(city)),
    ]);
    return hasData === 1 || hasEmptyMarker === 1;
  }

  // Store offers in a Redis Sorted Set (ZSET) with score = price.
  // This allows Redis to handle min/max range queries natively and return sorted results.
  public async saveHotels(
    city: string,
    hotels: DeduplicatedHotel[],
    ttlSeconds?: number
  ): Promise<void> {
    const key = this.keyFor(city);
    const emptyKey = this.emptyKeyFor(city);
    const ttl = ttlSeconds ?? this.defaultTtl;
    const pipe = this.client.pipeline();

    pipe.del(key);
    pipe.del(emptyKey);

    if (hotels.length === 0) {
      // Remember empty cities so we do not repeatedly pound upstream suppliers
      pipe.set(emptyKey, '1', 'EX', ttl);
    } else {
      for (const h of hotels) {
        pipe.zadd(key, h.price, JSON.stringify(h));
      }
      pipe.expire(key, ttl);
    }

    await pipe.exec();
  }

  // Run ZRANGEBYSCORE to get results already ordered by price
  public async getHotelsByPrice(
    city: string,
    minPrice?: number,
    maxPrice?: number
  ): Promise<DeduplicatedHotel[]> {
    const emptyMarker = await this.client.exists(this.emptyKeyFor(city));
    if (emptyMarker === 1) return [];

    const key = this.keyFor(city);
    const min = minPrice !== undefined ? minPrice : '-inf';
    const max = maxPrice !== undefined ? maxPrice : '+inf';

    const raw = await this.client.zrangebyscore(key, min, max);
    if (!raw || raw.length === 0) return [];

    return raw.map((item) => JSON.parse(item) as DeduplicatedHotel);
  }

  public async ping(): Promise<number> {
    const start = Date.now();
    await this.client.ping();
    return Date.now() - start;
  }

  public async disconnect(): Promise<void> {
    try {
      if (this.client.status !== 'end') await this.client.quit();
    } catch {
      this.client.disconnect();
    }
  }
}

let instance: RedisService | null = null;

export function getRedisService(): RedisService {
  if (!instance) instance = new RedisService();
  return instance;
}

export function setRedisService(service: RedisService): void {
  instance = service;
}
