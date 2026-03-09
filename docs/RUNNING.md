# How to Run the Project

This project supports two primary ways to run: **Full Docker** (easiest) and **Hybrid Development** (best for coding).

## Prerequisites

- Node.js 20+
- Docker & Docker Compose
- **pnpm** (Required for frontend)
  ```bash
  npm install -g pnpm
  ```

## Option 1: Full Docker (Recommended for quick start)

Run everything inside containers. This includes Database, Backend, and Frontend.

1. **Start Services**
   ```bash
   docker-compose up -d --build
   ```

2. **Access Applications**
   - **Frontend (Admin)**: [http://localhost:3000](http://localhost:3000)
   - **Backend API**: [http://localhost:3001](http://localhost:3001)
   - **Swagger Docs**: [http://localhost:3001/api/docs](http://localhost:3001/api/docs)

3. **Stop Services**
   ```bash
   docker-compose down
   ```

## Option 2: Hybrid Development (Recommended for active coding)

Run databases in Docker, but run backend/frontend locally for faster feedback.

1. **Start Infrastructure Only**
   ```bash
   # Starts Postgres, Redis, RabbitMQ
   docker-compose up -d postgres redis rabbitmq
   ```

2. **Start Backend** (Terminal 1)
   ```bash
   cd backend
   npm install
   npm run start:dev
   ```

3. **Start Frontend** (Terminal 2)
   ```bash
   cd frontend
   pnpm install
   pnpm dev
   ```

## Troubleshooting

- **Port Conflicts**: Ensure ports `3000` (Frontend), `3001` (Backend), and `5432` (Postgres) are free.
- **pnpm Missing**: If `pnpm` command is not found, install it via `npm install -g pnpm`.
- **Database Connection**: If backend fails to connect, ensure `docker-compose up -d postgres` is healthy.
