# Web-Based Anti-Carnapping Unit Record Management System

A React + TypeScript frontend with a Flask REST API and a MariaDB/MySQL database.

## Requirements

- Python 3.11 or newer
- Node.js 20 or newer
- MariaDB or MySQL

## Quick start

1. Create the database and import `database/schema.sql`.
2. Copy `.env.example` to `.env` and update the database and mail settings.
3. Install backend dependencies:
   `pip install -r requirements.txt`
4. Create an initial administrator:
   `python scripts/create_admin.py`
5. Start the Flask API:
   `python run.py`
6. In another terminal, start the React frontend:
   ```powershell
   cd frontend
   npm install
   npm run dev
   ```
7. Open `http://127.0.0.1:5173/`.

The React application is the only user-facing frontend. Vite proxies `/api`
requests to the Flask API at `http://127.0.0.1:5000`.

## Included features

- Admin and officer authentication
- Password visibility toggle and email-based password reset
- Case intake, tracking, queue, and status updates
- User management and password changes
- Weekly, monthly, and annual reports
- Barangay hotspot analysis
- SQL, PDF, Excel, and CSV database exports
- Database backups and restore
- Firebase Firestore sync when enabled

## Documentation

- [API Reference](docs/api/API_REFERENCE.md)
- [Frontend README](frontend/README.md)
- [Quick Start Guide](docs/setup/QUICK_START.md)
