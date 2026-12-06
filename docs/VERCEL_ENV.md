# Vercel environment variables (copy-paste)

Create **two** Vercel projects from `https://github.com/Shakefire/independentcollation`.

---

## 1. Super Admin

- **Root Directory:** `apps/super-admin`
- Source file: `apps/super-admin/.env.production.example`

| Name | Value |
| --- | --- |
| `API_BASE_URL` | `https://erms-api-production.hassankabeer8935.workers.dev` |
| `NEXT_PUBLIC_API_BASE_URL` | `https://erms-api-production.hassankabeer8935.workers.dev` |
| `NEXT_PUBLIC_UI_ONLY` | `0` |

---

## 2. Public Results

- **Root Directory:** `apps/public-web`
- Source file: `apps/public-web/.env.production.example`

| Name | Value |
| --- | --- |
| `API_BASE_URL` | `https://erms-api-production.hassankabeer8935.workers.dev` |
| `NEXT_PUBLIC_API_BASE_URL` | `https://erms-api-production.hassankabeer8935.workers.dev` |

---

## After both sites are live

Add each Vercel HTTPS origin to Cloudflare Worker `ALLOWED_ORIGINS` in `backend/wrangler.toml` `[env.production.vars]`, then redeploy:

```bash
cd backend
npx wrangler deploy --env production
```

Example:

```text
ALLOWED_ORIGINS=https://your-admin.vercel.app,https://your-public.vercel.app,http://localhost:3000,http://localhost:3001
```
