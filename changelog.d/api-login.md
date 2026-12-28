## 2026-12-28 - Dashboard login on the /api/bob/ routes

### Changed
- `nginx.conf`: every `/api/bob/` location now sets `auth_basic`, like the page and `/api/voice/signed-url`. The browser already sends that login with each panel request.
- `frontend/src/infra-wiring.test.js`: fails when any location outside a short open list has no login.
- `htpasswd` is no longer tracked, and `deploy.sh` skips it. The file lives only on the NAS, so a deploy cannot overwrite it.
