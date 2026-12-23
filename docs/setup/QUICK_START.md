# Quick Start

## Requirements

- Python 3.11 or newer
- Node.js 20 or newer
- MariaDB or MySQL

## Backend

1. Import `database/schema.sql`.
2. Copy `.env.example` to `.env`.
3. Set `MYSQL_HOST`, `MYSQL_USER`, `MYSQL_PASSWORD`, and `MYSQL_DB`.
4. Install dependencies with `pip install -r requirements.txt`.
5. Create an administrator with `python scripts/create_admin.py`.
6. Start the API with `python run.py`.

The API listens on `http://127.0.0.1:5000`.

## Frontend

1. Run `cd frontend`.
2. Install dependencies with `npm install`.
3. Start Vite with `npm run dev`.
4. Open `http://127.0.0.1:5173`.

Vite proxies `/api` requests to the Flask API.

## Verification

- `python scripts/test_barangay_system.py`
- `python scripts/test_ph_timezone.py`
- `npm run lint`
- `npm run build`
