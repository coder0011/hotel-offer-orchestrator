export interface SupplierHotel {
  hotelId: string;
  name: string;
  price: number;
  city: string;
  commissionPct: number;
}

export interface DeduplicatedHotel {
  name: string;
  price: number;
  supplier: string;
  commissionPct: number;
}

export interface HotelQueryParams {
  city: string;
  minPrice?: number;
  maxPrice?: number;
}

export interface ServiceHealth {
  status: 'healthy' | 'unhealthy' | 'connected' | 'disconnected';
  latencyMs?: number;
  error?: string;
  endpoint?: string;
}

export interface HealthResponse {
  status: 'healthy' | 'degraded' | 'unhealthy';
  timestamp: string;
  services: {
    supplierA: ServiceHealth;
    supplierB: ServiceHealth;
    redis: ServiceHealth;
    temporal: ServiceHealth;
  };
}
