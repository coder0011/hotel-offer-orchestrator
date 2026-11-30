# Hotel Offer Orchestrator

A distributed microservice that aggregates hotel offers from multiple suppliers, deduplicates identical hotels by selecting the lowest price, and uses **Redis Sorted Sets (`ZSET`)** for high-performance price range filtering. Workflow orchestration and fault tolerance are powered by **Temporal.io** backed by **MySQL 8**.

---

## Architecture Flow

```mermaid
flowchart TD
    Client["Client / Postman"]
    API["Express API Server (:3000)"]
    TemporalServer["Temporal Server (:7233)"]
    MySQL[("MySQL 8 (:3306)")]
    Worker["Temporal Worker Process"]
    Redis[("Redis Cache (:6379)")]
    SupplierA["Supplier A (:3000/supplierA/hotels)"]
    SupplierB["Supplier B (:3000/supplierB/hotels)"]

    Client -->|"GET /api/hotels?city=delhi&minPrice=...&maxPrice=..."| API
    Client -->|"GET /health"| API

    API -->|"1. Check Cache"| Redis
    API -.->|"Cache Miss: Trigger Workflow"| TemporalServer
    TemporalServer --- MySQL
    TemporalServer -->|"Dispatch Activities"| Worker
    Worker -->|"Fetch Offers"| SupplierA
    Worker -->|"Fetch Offers"| SupplierB
    Worker -->|"Deduplicate (Cheapest Wins)"| Worker
    Worker -->|"Store ZSET (score = price)"| Redis

    API -->|"2. Query Range (ZRANGEBYSCORE)"| Redis
    Redis -->|"Filtered Hotels"| API
    API -->|"JSON Response"| Client
```

---

## How It Works

1. **In-Redis Price Filtering (`ZSET`)**:
   Instead of pulling all hotel records into Node.js memory to filter them, offers are stored in a Redis Sorted Set (`hotels:<city>`) with `score = price`. Range queries execute natively in Redis via `ZRANGEBYSCORE key min max`, returning results already sorted cheapest-first in sub-milliseconds.
2. **Temporal Workflow Orchestration**:
   When a city's offers are not in cache, Temporal runs an aggregation workflow:
   - Calls Supplier A and Supplier B concurrently via activities.
   - Uses `Promise.allSettled`: if one supplier fails or times out, the service still returns the healthy supplier's offers instead of failing the entire request.
   - Activities auto-retry with exponential backoff on transient network issues.
3. **Smart Deduplication**:
   - Compares normalized hotel names (trimmed, lowercase).
   - If both suppliers offer the same hotel, the lower price wins. In case of a price tie, the higher commission percentage is chosen.
   - Hotels unique to one supplier are preserved.
4. **Caching & Negative Caching**:
   - Deduplicated results are cached with a 5-minute TTL.
   - Cities with zero results (e.g. `atlantis`) store an empty marker key (`hotels:<city>:empty`) so repeated searches don't repeatedly hit upstream supplier APIs.

---

## Tech Stack & Versions

| Component | Technology | Version | Description |
|---|---|---|---|
| **Runtime** | Node.js | `20-slim` | Active LTS image with native glibc support |
| **Language** | TypeScript | `^5.7.2` | Strict type safety |
| **Framework** | Express | `^4.21.2` | Production LTS REST API framework |
| **Orchestration** | Temporal TypeScript SDK | `^1.27.0` | Latest Temporal SDK (`workflow`, `activity`, `worker`, `client`) |
| **State Store** | MySQL | `8.0` | Production persistence backend for Temporal Server |
| **Cache & Filtering** | Redis | `7-alpine` | In-memory Sorted Sets via `ioredis` (`^5.6.1`) |
| **Validation** | Zod | `^3.24.2` | Request query parameter schema validation |
| **HTTP Client** | Axios | `^1.21.1` | Latest HTTP client for supplier activities |
| **Testing** | Jest & Supertest | `^29.7.0` / `^7.0.0` | 33 automated unit & integration tests |
| **API Testing** | Postman CLI | `1.75.0` | 25 assertions covering 10 test requests |

---

## Quick Start (Docker Compose)

Start the entire stack (Express API, Temporal Server, MySQL 8, Redis, and Temporal Web UI):

```bash
docker-compose up -d
```

### Running Services:
- **Express API**: [http://localhost:3000](http://localhost:3000)
- **Temporal Web UI**: [http://localhost:8080](http://localhost:8080)
- **Redis Server**: `localhost:6379`
- **Temporal Server**: `localhost:7233`
- **MySQL 8 Server**: `localhost:3306`

To view container status:
```bash
docker-compose ps
```

To stop all services:
```bash
docker-compose down
```

---

## Local Development (Without Docker)

If you prefer running the Node app directly on your host:

```bash
# 1. Install dependencies
npm install

# 2. Build TypeScript
npm run build

# 3. Start local development server (with hot reload)
npm run dev

# Or start compiled production build
npm start
```

*Note: Requires local Redis on `localhost:6379`. If Temporal is not running locally, the app automatically switches to direct fallback mode.*

---

## API Endpoints

### 1. Get Aggregated & Price-Filtered Hotels
`GET /api/hotels`

#### Query Parameters:
- `city` (string, **required**): City name (e.g. `delhi`, `mumbai`, `bangalore`)
- `minPrice` (number, *optional*): Minimum price filter
- `maxPrice` (number, *optional*): Maximum price filter

#### Example:
```bash
curl "http://localhost:3000/api/hotels?city=delhi&minPrice=5000&maxPrice=6000"
```

#### Response (200 OK):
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

Checks connectivity and latency for Supplier A, Supplier B, Redis, and Temporal.

#### Example:
```bash
curl "http://localhost:3000/health"
```

#### Response (200 OK):
```json
{
  "status": "healthy",
  "timestamp": "2026-11-30T18:36:48.821Z",
  "services": {
    "supplierA": {
      "status": "healthy",
      "latencyMs": 25,
      "endpoint": "http://localhost:3000/supplierA/health"
    },
    "supplierB": {
      "status": "healthy",
      "latencyMs": 23,
      "endpoint": "http://localhost:3000/supplierB/health"
    },
    "redis": {
      "status": "connected",
      "latencyMs": 20
    },
    "temporal": {
      "status": "connected",
      "latencyMs": 22,
      "endpoint": "temporal:7233"
    }
  }
}
```

---

### 3. Mock Supplier Endpoints
- `GET /supplierA/hotels?city=delhi`: Direct Supplier A offers.
- `GET /supplierB/hotels?city=delhi`: Direct Supplier B offers.
- `GET /supplierA/hotels?city=delhi&fail=true`: Simulates supplier outage (500 error) to test resilience.

---

## Running Tests

### 1. Jest Test Suite (Unit & Integration)
```bash
# Run all 33 tests
npm test

# Run unit tests only
npm run test:unit

# Run integration tests only
npm run test:integration
```

### 2. Postman Collection Tests
Run the 10-request Postman test suite directly from your terminal:
```bash
npm run test:postman
```
*Tests full list aggregation, price range slicing, luxury filters, empty cities, input validation errors, and health diagnostics.*

---

## Project Structure

```
├── docker-compose.yml           # MySQL 8, Temporal, Temporal UI, Redis, App
├── Dockerfile                   # Multi-stage Node 20 Slim build
├── package.json                 # Dependencies & test scripts
├── postman_collection.json      # Postman collection (v2.1) with 25 assertions
├── src/
│   ├── index.ts                 # App bootstrap & graceful shutdown
│   ├── server.ts                # Express setup, middleware & routing
│   ├── mock/
│   │   └── hotels.data.ts       # Supplier A & B mock hotel catalogs
│   ├── routes/
│   │   ├── healthRoutes.ts      # GET /health diagnostics
│   │   └── hotelRoutes.ts       # GET /api/hotels with Zod validation
│   ├── services/
│   │   ├── deduplicator.ts      # Pure hotel deduplication logic
│   │   └── redisService.ts      # Redis ZSET price filtering & caching
│   ├── suppliers/
│   │   └── supplierRoutes.ts    # Mock supplier endpoints & failure simulation
│   ├── temporal/
│   │   ├── activities.ts        # Supplier fetch & Redis save activities
│   │   ├── client.ts            # Temporal client & direct fallback logic
│   │   ├── worker.ts            # Temporal background worker
│   │   └── workflows.ts         # aggregateHotelsWorkflow
│   └── types/
│       └── index.ts             # TypeScript domain interfaces
└── tests/
    ├── integration/
    │   └── api.test.ts          # Supertest route & health tests
    └── unit/
        ├── activities.test.ts   # Activity tests with mocked Axios
        ├── deduplicator.test.ts # Deduplication rules & tie-breaking
        └── redisService.test.ts # Redis ZSET pipeline & range tests
```
