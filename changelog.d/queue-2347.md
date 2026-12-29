## 2026-12-28 - Roundtable tab: one session as a transit map

### Added
- `frontend/src/roundtable/`: Roundtable tab (Iris token system 28). Session picker, SVG map drawn from the export JSON, idea detail, plain-text transcript. The sample session in `fixtures/` is synthetic and shows only in development.
- `nginx.conf` + `docker-compose.yml`: `/api/roundtable/` serves the session exports in `/volume1/docker/spartan-status/roundtable/`, read-only and behind the dashboard login.

### Changed
- `frontend/src/App.jsx` / `App.css`: Fleet | Roundtable header tabs. Fleet is unchanged.
