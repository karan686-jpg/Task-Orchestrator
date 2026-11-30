FROM node:20-alpine

WORKDIR /app

# Copy dependency manifests for optimal Docker layer caching
COPY backend/package*.json ./backend/

# Install dependencies inside backend directory
RUN cd backend && npm install

# Copy application source code
COPY backend ./backend

EXPOSE 5000

CMD ["node", "backend/server.js"]

