import axios from 'axios';
import { fetchSupplierA, fetchSupplierB, saveHotelsToRedis } from '../../src/temporal/activities';
import { getRedisService } from '../../src/services/redisService';

jest.mock('axios');
const mockedAxios = axios as jest.Mocked<typeof axios>;

describe('Temporal Activities', () => {
  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('fetchSupplierA', () => {
    it('should query Supplier A endpoint and return data', async () => {
      const mockData = [
        { hotelId: 'A-1', name: 'Holtin', price: 6000, city: 'delhi', commissionPct: 10 },
      ];
      mockedAxios.get.mockResolvedValueOnce({ data: mockData });

      const result = await fetchSupplierA('delhi');
      expect(result).toEqual(mockData);
      expect(mockedAxios.get).toHaveBeenCalledWith(
        expect.stringContaining('supplierA/hotels'),
        expect.objectContaining({ params: { city: 'delhi' } })
      );
    });
  });

  describe('fetchSupplierB', () => {
    it('should query Supplier B endpoint and return data', async () => {
      const mockData = [
        { hotelId: 'B-1', name: 'Holtin', price: 5340, city: 'delhi', commissionPct: 20 },
      ];
      mockedAxios.get.mockResolvedValueOnce({ data: mockData });

      const result = await fetchSupplierB('delhi');
      expect(result).toEqual(mockData);
      expect(mockedAxios.get).toHaveBeenCalledWith(
        expect.stringContaining('supplierB/hotels'),
        expect.objectContaining({ params: { city: 'delhi' } })
      );
    });
  });

  describe('saveHotelsToRedis', () => {
    it('should call redisService.saveHotels with city and deduplicated list', async () => {
      const redisService = getRedisService();
      const spy = jest.spyOn(redisService, 'saveHotels').mockResolvedValueOnce();

      const hotels = [
        { name: 'Holtin', price: 5340, supplier: 'Supplier B', commissionPct: 20 },
      ];

      await saveHotelsToRedis('delhi', hotels);
      expect(spy).toHaveBeenCalledWith('delhi', hotels);
    });
  });
});
