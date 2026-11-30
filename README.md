# Hotel Offer Orchestrator

A resilient, distributed microservice built with **Node.js (TypeScript)**, **Express**, **Temporal.io**, **Redis**, and **Docker Compose**.

The service aggregates hotel offers from multiple supplier APIs, deduplicates offers by hotel name (selecting the lowest price and preserving winning commission rates), caches deduplicated results in Redis, and executes high-performance price range filtering directly inside Redis using Sorted Sets (`ZSET`).

---

## Architecture Overview

```mermaid
flowchart TD
    Client["Client / Postman"]
    API["Express API Server (:3000)"]
    Worker["Temporal Worker Process"]
    TemporalServer["Temporal Server (:7233)"]
    Redis[("Redis Cache (:6379)")]
    SupplierA["Mock Supplier A (:3000/supplierA/hotels)"]
    SupplierB["Mock Supplier B (:3000/supplierB/hotels)"]

    Client -->|"GET /api/hotels?city=delhi&minPrice=...&maxPrice=..."| API
    Client -->|"GET /health"| API

    API -->|"1. Check Redis Cache"| Redis
    API -.->|"Cache Miss: Start Workflow"| TemporalServer
    TemporalServer -->|"Dispatch Activities"| Worker
    Worker -->|"Fetch Offers"| SupplierA
    Worker -->|"Fetch Offers"| SupplierB
    Worker -->|"Deduplicate (Cheapest Price Wins)"| Worker
    Worker -->|"Write Sorted Set (ZSET)"| Redis

    API -->|"2. Query Range via ZRANGEBYSCORE"| Redis
    Redis -->|"Price-Filtered Hotels"| API
    API -->|"JSON Response"| Client
```

---

## Key Features

1. **Distributed Workflow Orchestration (Temporal.io)**:
   - Aggregation is driven by a Temporal workflow executing concurrent activity calls.
   - Activity retry policies with exponential backoff handle transient supplier hiccups.
   - **Graceful Single-Supplier Degradation**: If one supplier is down, offers from the healthy supplier are retained and returned rather than failing the entire request.
   - **Direct Fallback Mode**: If Temporal Server is unavailable during local testing, an internal direct execution fallback runs automatically.

2. **In-Redis Price Filtering (Sorted Sets / `ZSET`)**:
   - Deduplicated hotels are stored in Redis Sorted Sets at key `hotels:<city>` where the **score** is the hotel's `price`, and the **member** is the serialized JSON hotel object.
   - Filtering is executed in Redis using `ZRANGEBYSCORE key <minPrice> <maxPrice>`.
   - Results are inherently sorted ascending by price at sub-millisecond latency.
   - A configurable TTL (default `300s`) balances fresh supplier data with high-throughput cache performance.

3. **Intelligent Deduplication**:
   - Hotel names are normalized (trimmed, case-insensitive).
   - If a hotel is provided by both suppliers, the cheaper price is selected.
   - Preserves proper supplier attribution (`"Supplier A"` vs `"Supplier B"`) and `commissionPct`.
   - Unique hotels from either supplier are fully preserved.

4. **Production Ready**:
   - Multi-stage `Dockerfile` (Node 20 Slim).
   - Complete `docker-compose.yml` orchestrating Express App, Redis, MySQL 8, Temporal Server, and Temporal Web UI.
   - Comprehensive Jest unit and integration tests (33 tests).
   - Postman Collection (v2.1) ready to import with automated assertions.

---

## Tech Stack

- **Runtime**: Node.js 20+ (TypeScript)
- **Framework**: Express 4.x
- **Workflow Engine**: Temporal.io TypeScript SDK (`@temporalio/workflow`, `@temporalio/activity`, `@temporalio/client`, `@temporalio/worker`)
- **Persistence Database**: MySQL 8.0 (Temporal cluster store)
- **Cache & Datastore**: Redis 7 (via `ioredis`)
- **Validation**: Zod
- **Testing**: Jest, Supertest, ts-jest
- **Orchestration**: Docker & Docker Compose

---

## Quick Start with Docker Compose

The fastest way to spin up the entire distributed system (App, Redis, Temporal Server, and Temporal Web UI):

```bash
docker-compose up --build
```

### Services Started:
- **Express API Server**: [http://localhost:3000](http://localhost:3000)
- **Temporal Web UI**: [http://localhost:8080](http://localhost:8080)
- **Redis Server**: `localhost:6379`
- **Temporal Server (MySQL 8 persistence)**: `localhost:7233`
- **MySQL 8 Server**: `localhost:3306`

---

## Local Development (Without Docker)

### 1. Prerequisites
- Node.js 20+
- Redis (running locally or via `docker run -p 6379:6379 redis:7-alpine`)
- (Optional) Temporal CLI dev server: `temporal server start-dev`

### 2. Setup
```bash
# Install dependencies
npm install

# Setup environment variables
cp .env.example .env

# Build TypeScript
npm run build
```

### 3. Run Application
```bash
# Start API and Worker concurrently (development mode with hot-reload)
npm run dev

# Or run compiled production build
npm start
```

---

## API Reference

### 1. Get Aggregated & Filtered Hotels
`GET /api/hotels`

#### Query Parameters:
| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `city` | string | **Yes** | City name (e.g. `delhi`, `mumbai`, `bangalore`) |
| `minPrice` | number | No | Minimum price filter (inclusive) |
| `maxPrice` | number | No | Maximum price filter (inclusive) |

#### Example Request:
```bash
curl "http://localhost:3000/api/hotels?city=delhi&minPrice=5000&maxPrice=6000"
```

#### Example Response (HTTP 200):
```json
[
  {
    "name": "Holtin",
    "price": 5340,
    "supplier": "Supplier B",
    "commissionPct": 20
  },
  {
    "name": "Radison",
    "price": 5900,
    "supplier": "Supplier A",
    "commissionPct": 13
  }
]
```

---

### 2. Diagnostic Health Check
`GET /health`

Checks the real-time operational status of Supplier A, Supplier B, Redis, and Temporal.

#### Example Request:
```bash
curl "http://localhost:3000/health"
```

#### Example Response:
```json
{
  "status": "healthy",
  "timestamp": "2026-11-30T17:15:00.000Z",
  "services": {
    "supplierA": {
      "status": "healthy",
      "latencyMs": 4,
      "endpoint": "http://localhost:3000/supplierA/health"
    },
    "supplierB": {
      "status": "healthy",
      "latencyMs": 3,
      "endpoint": "http://localhost:3000/supplierB/health"
    },
    "redis": {
      "status": "connected",
      "latencyMs": 2
    },
    "temporal": {
      "status": "connected",
      "latencyMs": 5,
      "endpoint": "localhost:7233"
    }
  }
}
```

---

### 3. Mock Supplier Endpoints
- `GET /supplierA/hotels?city=delhi`: Mock hotel offers from Supplier A.
- `GET /supplierB/hotels?city=delhi`: Mock hotel offers from Supplier B.
- `GET /supplierA/hotels?city=delhi&fail=true`: Simulates 500 error to test resilient fallback behavior.

---

## Automated Testing

Run the test suite covering deduplication, Redis Sorted Sets, activity execution, validation, and API routes:

```bash
# Run all Jest tests
npm test

# Run unit tests only
npm run test:unit

# Run integration tests only
npm run test:integration

# Run Postman collection against running server via Postman CLI
npm run test:postman
```

---

## Postman Collection

Import `postman_collection.json` into Postman to execute pre-configured requests with automated test assertions:
1. Open Postman -> Click **Import**.
2. Select `postman_collection.json` from the repository root.
3. Collection contains:
   - Full offer aggregation for Delhi (asserts Holtin @ 5340 from Supplier B, Radison @ 5900 from Supplier A).
   - Price range filters (`minPrice=5000&maxPrice=5500`).
   - Luxury tier filters (`minPrice=9000&maxPrice=12000`).
   - Unknown city assertions (`[]`).
   - Request parameter validations (400 Bad Request).
   - Health diagnostics.
   - Simulated supplier outage.
