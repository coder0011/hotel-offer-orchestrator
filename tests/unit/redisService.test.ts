import { RedisService } from '../../src/services/redisService';
import { DeduplicatedHotel } from '../../src/types';

describe('RedisService', () => {
  let redisService: RedisService;
  let mockPipeline: any;
  let mockClient: any;

  beforeEach(() => {
    mockPipeline = {
      del: jest.fn().mockReturnThis(),
      zadd: jest.fn().mockReturnThis(),
      expire: jest.fn().mockReturnThis(),
      set: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue([['ok']]),
    };

    mockClient = {
      pipeline: jest.fn().mockReturnValue(mockPipeline),
      exists: jest.fn().mockResolvedValue(0),
      zrangebyscore: jest.fn().mockResolvedValue([]),
      ping: jest.fn().mockResolvedValue('PONG'),
      quit: jest.fn().mockResolvedValue('OK'),
      disconnect: jest.fn(),
      status: 'ready',
    };

    redisService = new RedisService(mockClient as any);
  });

  it('should save hotels with price as score and json as member in ZSET', async () => {
    const hotels: DeduplicatedHotel[] = [
      { name: 'Holtin', price: 5340, supplier: 'Supplier B', commissionPct: 20 },
      { name: 'Radison', price: 5900, supplier: 'Supplier A', commissionPct: 13 },
    ];

    await redisService.saveHotels('delhi', hotels);

    expect(mockPipeline.del).toHaveBeenCalledWith('hotels:delhi');
    expect(mockPipeline.zadd).toHaveBeenCalledWith(
      'hotels:delhi',
      5340,
      JSON.stringify(hotels[0])
    );
    expect(mockPipeline.zadd).toHaveBeenCalledWith(
      'hotels:delhi',
      5900,
      JSON.stringify(hotels[1])
    );
    expect(mockPipeline.expire).toHaveBeenCalledWith('hotels:delhi', expect.any(Number));
    expect(mockPipeline.exec).toHaveBeenCalled();
  });

  it('should mark key as empty when saving an empty list', async () => {
    await redisService.saveHotels('delhi', []);

    expect(mockPipeline.set).toHaveBeenCalledWith(
      'hotels:delhi:empty',
      '1',
      'EX',
      expect.any(Number)
    );
    expect(mockPipeline.exec).toHaveBeenCalled();
  });

  it('should query ZRANGEBYSCORE with unbounded range when min/max not provided', async () => {
    const mockHotel: DeduplicatedHotel = {
      name: 'Holtin',
      price: 5340,
      supplier: 'Supplier B',
      commissionPct: 20,
    };
    mockClient.zrangebyscore.mockResolvedValue([JSON.stringify(mockHotel)]);

    const results = await redisService.getHotelsByPrice('delhi');

    expect(mockClient.zrangebyscore).toHaveBeenCalledWith('hotels:delhi', '-inf', '+inf');
    expect(results).toHaveLength(1);
    expect(results[0].name).toBe('Holtin');
  });

  it('should query ZRANGEBYSCORE with specific minPrice and maxPrice', async () => {
    await redisService.getHotelsByPrice('delhi', 5000, 6000);

    expect(mockClient.zrangebyscore).toHaveBeenCalledWith('hotels:delhi', 5000, 6000);
  });

  it('should return empty array immediately when empty marker exists in cache', async () => {
    mockClient.exists.mockResolvedValue(1); // empty key exists

    const results = await redisService.getHotelsByPrice('atlantis');

    expect(results).toEqual([]);
    expect(mockClient.zrangebyscore).not.toHaveBeenCalled();
  });

  it('should return true for hasCachedHotels if zset exists', async () => {
    mockClient.exists.mockImplementation((key: string) => {
      if (key === 'hotels:delhi') return Promise.resolve(1);
      return Promise.resolve(0);
    });

    const isCached = await redisService.hasCachedHotels('delhi');
    expect(isCached).toBe(true);
  });

  it('should ping redis and return latency', async () => {
    const latency = await redisService.ping();
    expect(typeof latency).toBe('number');
    expect(mockClient.ping).toHaveBeenCalled();
  });
});
