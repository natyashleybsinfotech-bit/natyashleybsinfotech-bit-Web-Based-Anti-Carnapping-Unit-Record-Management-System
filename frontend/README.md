# Anti-Carnapping Unit frontend

React, TypeScript, and Vite frontend for the Flask case-management API.

## Run locally

1. Start the Flask backend from the project directory:
   `python run.py`
2. Ensure the configured MySQL server is running.
3. In a separate terminal, install frontend dependencies and start Vite:
   ```powershell
   cd frontend
   npm install
   npm run dev
   ```
4. Open the Vite URL printed in the terminal (normally `http://localhost:5173`).

Vite proxies `/api` requests to `http://127.0.0.1:5000`, preserving Flask
session-cookie authentication during local development. The backend CORS
allowlist is configurable with `API_CORS_ORIGINS`.

## Included frontend foundation

- React Router page routes and animated route shell
- TanStack Query client and typed API request helper
- Tailwind CSS v4 and shadcn/ui components
- Framer Motion, Recharts, React Leaflet, and Sonner
- Responsive PNP navy layout, dark-mode support, login, and API-connected
- dashboard charts and case metrics
- API-connected workflows for case intake, queue, case records, user
  administration, reports, activity history, hotspots, and backups
