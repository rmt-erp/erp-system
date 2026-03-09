# ===========================================
# NestJS Backend Dockerfile - Development
# ===========================================

FROM node:20-alpine AS development

WORKDIR /app

# Install dependencies first (for better caching)
COPY package*.json ./
RUN npm install

# Copy source code
COPY . .

# Expose port
EXPOSE 3001

# Start in development mode with hot-reload
CMD ["npm", "run", "start:dev"]
