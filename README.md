# Travel & Tour ERP System

A comprehensive Enterprise Resource Planning system for travel agencies built with modern technologies.

## Tech Stack

- **Frontend**: Next.js 14 (App Router), TypeScript, Tailwind CSS, shadcn/ui
- **Backend**: NestJS, TypeORM, PostgreSQL
- **Infrastructure**: Docker, Nginx, Redis, RabbitMQ, Alibaba OSS

## Quick Start

### Prerequisites

- Docker & Docker Compose
- Node.js 20+
- pnpm 8+

### Development Setup

```bash
# 1. Clone and navigate to project
cd /home/roman/Documents/coding/rmt-erp

# 2. Copy environment file
cp .env.example .env

# 3. Start infrastructure services
docker-compose up -d

# 4. Start backend (in separate terminal)
cd backend
npm install
npm run start:dev

# 5. Start frontend (in separate terminal)
cd frontend
pnpm install
pnpm dev
```

### Access Points

| Service | URL |
|---------|-----|
| Admin Dashboard | http://localhost:3000 |
| API Gateway | http://localhost:3001 |
| API Docs (Swagger) | http://localhost:3001/api/docs |
| RabbitMQ Management | http://localhost:15672 |

## Project Structure

```
travel-erp/
├── backend/          # NestJS API Gateway & Services
├── frontend/         # Next.js Applications (Turborepo)
├── infrastructure/   # Docker, Nginx, DB scripts
└── docs/             # Documentation
```

## Modules

1. **CRM** - Lead & Customer Management
2. **Packages** - Tour Package Management
3. **Bookings** - Reservation System
4. **Inventory** - Hotels, Vehicles, Guides, Activities
5. **Vendors** - Supplier Management
6. **Documents** - Document Generation

## License

Proprietary - All Rights Reserved
