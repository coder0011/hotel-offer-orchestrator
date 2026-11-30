import express, { Request, Response, NextFunction } from 'express';
import cors from 'cors';
import { hotelRouter } from './routes/hotelRoutes';
import { healthRouter } from './routes/healthRoutes';
import { supplierRouter } from './suppliers/supplierRoutes';

export function createServer(): express.Application {
  const app = express();

  app.use(cors());
  app.use(express.json());
  app.use(express.urlencoded({ extended: true }));

  // Concise request logging
  app.use((req: Request, res: Response, next: NextFunction) => {
    const start = Date.now();
    res.on('finish', () => {
      const ms = Date.now() - start;
      console.log(`[HTTP] ${req.method} ${req.originalUrl} ${res.statusCode} (${ms}ms)`);
    });
    next();
  });

  // Base catalog
  app.get('/', (_req: Request, res: Response) => {
    res.json({
      name: 'Hotel Offer Orchestrator API',
      status: 'running',
      endpoints: {
        hotels: '/api/hotels?city=delhi&minPrice=5000&maxPrice=6000',
        health: '/health',
        supplierA: '/supplierA/hotels?city=delhi',
        supplierB: '/supplierB/hotels?city=delhi',
      },
    });
  });

  app.use('/', healthRouter);
  app.use('/', supplierRouter);
  app.use('/api', hotelRouter);

  // 404
  app.use((req: Request, res: Response) => {
    res.status(404).json({
      error: 'Not Found',
      message: `${req.method} ${req.path} not found`,
    });
  });

  // Global error handler
  app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
    console.error('Unhandled server error:', err);
    res.status(err.status || 500).json({
      error: err.name || 'InternalServerError',
      message: err.message || 'An unexpected error occurred',
    });
  });

  return app;
}

export const app = createServer();
