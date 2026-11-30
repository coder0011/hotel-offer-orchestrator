import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { getOrFetchHotels } from '../temporal/client';

export const hotelRouter = Router();

const querySchema = z
  .object({
    city: z.string({ required_error: 'Query parameter "city" is required' }).min(1, 'City cannot be empty'),
    minPrice: z
      .string()
      .optional()
      .transform((v) => (v !== undefined && v !== '' ? parseFloat(v) : undefined))
      .refine((v) => v === undefined || (!isNaN(v) && v >= 0), {
        message: 'minPrice must be non-negative',
      }),
    maxPrice: z
      .string()
      .optional()
      .transform((v) => (v !== undefined && v !== '' ? parseFloat(v) : undefined))
      .refine((v) => v === undefined || (!isNaN(v) && v >= 0), {
        message: 'maxPrice must be non-negative',
      }),
  })
  .refine(
    (d) => d.minPrice === undefined || d.maxPrice === undefined || d.minPrice <= d.maxPrice,
    {
      message: 'minPrice must be less than or equal to maxPrice',
      path: ['minPrice'],
    }
  );

// GET /api/hotels?city=delhi&minPrice=5000&maxPrice=6000
hotelRouter.get('/hotels', async (req: Request, res: Response) => {
  const parsed = querySchema.safeParse(req.query);
  if (!parsed.success) {
    return res.status(400).json({
      error: 'Invalid query parameters',
      details: parsed.error.flatten().fieldErrors,
    });
  }

  const { city, minPrice, maxPrice } = parsed.data;

  try {
    const hotels = await getOrFetchHotels(city, minPrice, maxPrice);
    return res.json(hotels);
  } catch (err: any) {
    console.error(`Failed to fetch offers for ${city}:`, err);
    return res.status(500).json({
      error: 'Failed to aggregate hotel offers',
      message: err.message || 'Internal server error',
    });
  }
});
