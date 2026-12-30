# Stage 1: Install dependencies
FROM node:22-alpine AS deps
WORKDIR /app

COPY package*.json ./
RUN npm ci --legacy-peer-deps

# Stage 2: Build Next.js standalone bundle
FROM node:22-alpine AS builder
WORKDIR /app

COPY --from=deps /app/node_modules ./node_modules
COPY package*.json ./
COPY tsconfig.json next.config.ts postcss.config.mjs tailwind.config.ts ./
COPY public ./public
COPY src ./src

ARG DEPLOYMENT_ENV=production
ENV DEPLOYMENT_ENV=$DEPLOYMENT_ENV
ARG NEXT_PUBLIC_API_URL
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL
ARG BACKEND_API_URL
ENV BACKEND_API_URL=$BACKEND_API_URL
ENV DOCKER_BUILD=true
ENV NEXT_TELEMETRY_DISABLED=1

RUN node -e "const mode=process.env.DEPLOYMENT_ENV; if(!['development','production'].includes(mode)) throw new Error('Invalid DEPLOYMENT_ENV'); if(mode==='production'){const target=process.env.NEXT_PUBLIC_API_URL==='same-origin'?process.env.BACKEND_API_URL:process.env.NEXT_PUBLIC_API_URL; let u; try{u=new URL(target)}catch{throw new Error('Production requires NEXT_PUBLIC_API_URL (or BACKEND_API_URL when same-origin)')}; if(u.protocol!=='https:'||u.origin!==target) throw new Error('Production requires an exact HTTPS API origin')}"
RUN npm run build

# Stage 3: Minimal production runtime
FROM node:22-alpine AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV PORT=3000
ENV HOSTNAME=0.0.0.0
ENV NEXT_TELEMETRY_DISABLED=1

COPY --from=builder /app/.next/standalone ./
COPY --from=builder /app/.next/static ./.next/static
COPY --from=builder /app/public ./public

RUN chown -R node:node /app

USER node

EXPOSE 3000

CMD ["node", "server.js"]
