---
name: security-enhancement
description: Security hardening guidelines for the Sales Manager app (API endpoints, Railway PostgreSQL, Supabase, QuickSend SMS, and React frontend).
---

# Security Enhancement Skill

Follow these rules when editing or adding features in this repository:

1. **No Hardcoded Secrets**
   - Never hardcode database URLs, API keys, passwords, or Basic Auth tokens in source files.
   - Read secrets from `process.env` in `api/` serverless functions (`RAILWAY_DATABASE_URL`, `QUICKSEND_API_USER`, `QUICKSEND_API_KEY`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`).

2. **Backend API Hardening (`api/`)**
   - Enforce allowed HTTP methods (e.g. `GET`-only or `POST`-only) and return `405` otherwise.
   - Validate all query/body parameters strictly (e.g. `/^[a-z0-9_]+$/i` for schema/subdomain identifiers).
   - Set security response headers (`X-Content-Type-Options: nosniff`, `Cache-Control: no-store`).
   - Do not expose stack traces or raw database error details to clients in production.

3. **Authentication & Public Routes**
   - Keep admin routes behind `ProtectedRoute` and only expose explicitly public customer routes (`/portal`, `/pay`, `/share`, `/gym-invoice`, `/i/:code`).
   - Verify Supabase JWT tokens on sensitive serverless endpoints.

4. **Frontend Safety**
   - Never expose server-only credentials in `VITE_` variables or client bundles.
   - Sanitize or escape dynamic text before rendering or exporting to CSV/PDF.
   - Avoid logging tokens, API keys, or personal phone numbers in production console logs.
