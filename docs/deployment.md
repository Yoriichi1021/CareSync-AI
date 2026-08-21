# Local Deployment Guide

## Local Setup (Self-Contained Docker)

1. Clone repository:
```bash
git clone <repo-url>
cd CareSync-AI
```

2. Environment Files:
```bash
cp .env.example .env
cp .env.example backend/.env
```
Set `SEED_DEMO_PASSWORD` in both `.env` files.

3. Start Infrastructure:
```bash
docker compose up -d
npm install
npm run prisma:generate
npm run db:migrate
npm run db:seed
```

4. Run Services:
- Backend: `npm run dev:backend` (Port 4000)
- Frontend: `npm run dev:frontend` (Port 3000)
- Worker: `npm run dev:worker` (BullMQ AI and Notification processing)

5. Verification:
```bash
npm test --workspace=backend
npm test --workspace=worker
npm run typecheck
npm run build
```
