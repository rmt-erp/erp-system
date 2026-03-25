# ===========================================
# NestJS Backend Dockerfile - Development
# ===========================================

FROM node:22-slim

WORKDIR /app

# 🐛 Prevent Puppeteer from downloading Chromium
ENV PUPPETEER_SKIP_DOWNLOAD=true
ENV PUPPETEER_SKIP_CHROMIUM_DOWNLOAD=true

# Copy only package files first (cache layer)
COPY package*.json ./

# Install dependencies (faster + consistent)
RUN npm ci

# Copy source code
COPY . .

# Expose port
EXPOSE 3001

# Start in dev mode (hot reload)
CMD ["npm", "run", "start:dev"]