# Stena Backend (Render) — 20250910-181938

Deploy: Render → New → Blueprint → peka på repo med denna `render.yaml`.

Endpoints (exempel):
- POST /api/auth/login
- GET  /api/crew/schedule (Bearer token)
- GET  /api/chief/certs
- POST /api/admin/run_payroll
- GET  /api/health

Roller & testkonton (lösenord `demo123`):
- Admin: admin@stenaline.com
- Chef: maskinchef.vinga@stenaline.com (finns för alla 8 fartyg)
- Manskap: maskin1.vinga@stenaline.com … maskin4.vinga@stenaline.com
