import { Router, Request, Response } from 'express';
import { mockSupplierAHotels, mockSupplierBHotels } from '../mock/hotels.data';

export const supplierRouter = Router();

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// Supplier A
supplierRouter.get('/supplierA/hotels', async (req: Request, res: Response) => {
  const city = (req.query.city as string)?.toLowerCase();
  const fail = req.query.fail === 'true';
  const delay = parseInt(req.query.delay as string, 10) || 0;

  if (delay > 0) await sleep(delay);

  if (fail) {
    return res.status(500).json({ error: 'Simulated Supplier A outage', supplier: 'Supplier A' });
  }

  if (!city) {
    return res.status(400).json({ error: 'Missing required "city" parameter' });
  }

  return res.json(mockSupplierAHotels.filter((h) => h.city.toLowerCase() === city));
});

supplierRouter.get('/supplierA/health', (req: Request, res: Response) => {
  if (req.query.fail === 'true') {
    return res.status(503).json({ status: 'unhealthy', supplier: 'Supplier A' });
  }
  return res.json({ status: 'healthy', supplier: 'Supplier A', timestamp: new Date().toISOString() });
});

// Supplier B
supplierRouter.get('/supplierB/hotels', async (req: Request, res: Response) => {
  const city = (req.query.city as string)?.toLowerCase();
  const fail = req.query.fail === 'true';
  const delay = parseInt(req.query.delay as string, 10) || 0;

  if (delay > 0) await sleep(delay);

  if (fail) {
    return res.status(500).json({ error: 'Supplier B simulated outage', supplier: 'Supplier B' });
  }

  if (!city) {
    return res.status(400).json({ error: 'Missing required "city" parameter' });
  }

  return res.json(mockSupplierBHotels.filter((h) => h.city.toLowerCase() === city));
});

supplierRouter.get('/supplierB/health', (req: Request, res: Response) => {
  if (req.query.fail === 'true') {
    return res.status(503).json({ status: 'unhealthy', supplier: 'Supplier B' });
  }
  return res.json({ status: 'healthy', supplier: 'Supplier B', timestamp: new Date().toISOString() });
});
