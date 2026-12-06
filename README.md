# Election results

Phase 1 foundation for three applications and one API.

| Application | Directory | Local URL |
| --- | --- | --- |
| Backend API | `backend` | http://localhost:8787 |
| Super Admin | `apps/super-admin` | http://localhost:3000 |
| Public website | `apps/public-web` | http://localhost:3001 |
| Field mobile | `apps/mobile` | Flutter |

```bash
pnpm install
cp backend/.dev.vars.example backend/.dev.vars
cp apps/super-admin/.env.example apps/super-admin/.env.local
cp apps/public-web/.env.example apps/public-web/.env.local
```

Replace `SESSION_SECRET` in `backend/.dev.vars` with at least 32 random characters.

```bash
pnpm db:migrate:local
pnpm dev:api
pnpm dev:admin
pnpm dev:web
```

Create the first local super administrator. This does not create a production account:

```bash
cd backend
SUPER_ADMIN_EMAIL="you@example.com" SUPER_ADMIN_PASSWORD="a-long-password" pnpm db:create-super-admin
```

On Windows PowerShell, set the variables first:

```powershell
$env:SUPER_ADMIN_EMAIL="you@example.com"
$env:SUPER_ADMIN_PASSWORD="a-long-password"
pnpm db:create-super-admin
```

Mobile:

```bash
cd apps/mobile
flutter pub get
flutter run --dart-define=API_BASE_URL=http://10.0.2.2:8787
```

Use `http://127.0.0.1:8787` on the iOS simulator.

Tests:

```bash
pnpm test
cd apps/mobile && flutter test
```

Do not deploy or apply remote migrations until that work is explicitly authorized. See `docs/` for architecture, database, authentication, and environment details.
