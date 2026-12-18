# SPA

SPA is a LAN-based academic scheduling application for Cebu Technological University, Argao Campus - Ginatilan Extension.

See `docs/SPA_Development_Roadmap.md` for the approved planning baseline and execution gates.

## P1 local setup

Backend:

```powershell
cd backend
python -m venv .venv
.\\.venv\\Scripts\\python.exe -m pip install -r requirements.txt
copy .env.example .env
.\\.venv\\Scripts\\python.exe manage.py migrate
.\\.venv\\Scripts\\python.exe manage.py seed_p1
.\\.venv\\Scripts\\python.exe manage.py runserver 127.0.0.1:8101
```

Frontend:

```powershell
cd frontend
npm install
npm run dev
```

The P1 development database is MySQL 8.4. The test suite uses `spa_test`. Secrets are stored in `backend/.env`, which is excluded from Git.
