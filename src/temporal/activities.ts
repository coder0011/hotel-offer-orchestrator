import axios from 'axios';
import { SupplierHotel, DeduplicatedHotel } from '../types';
import { getRedisService } from '../services/redisService';

export async function fetchSupplierA(
  city: string,
  baseUrl?: string
): Promise<SupplierHotel[]> {
  const url =
    baseUrl ||
    process.env.SUPPLIER_A_URL ||
    'http://localhost:3000/supplierA/hotels';

  const response = await axios.get<SupplierHotel[]>(url, {
    params: { city },
    timeout: 5000,
  });

  return response.data;
}

export async function fetchSupplierB(
  city: string,
  baseUrl?: string
): Promise<SupplierHotel[]> {
  const url =
    baseUrl ||
    process.env.SUPPLIER_B_URL ||
    'http://localhost:3000/supplierB/hotels';

  const response = await axios.get<SupplierHotel[]>(url, {
    params: { city },
    timeout: 5000,
  });

  return response.data;
}

export async function saveHotelsToRedis(
  city: string,
  hotels: DeduplicatedHotel[]
): Promise<void> {
  const redisService = getRedisService();
  await redisService.saveHotels(city, hotels);
}
