# Uptrix Control Plane

Deploy and manage apps on your own VPS from a web UI: Git or ZIP deploys, process control, Docker/test servers,
file manager, terminal and live server metrics.

```
client/   React + Vite UI
server/   Node/Express API + WebSocket gateway (talks to your VPS over SSH)
```

## 1. First-time security checklist (do this before anything else)

An earlier version of this repository contained a hard-coded VPS IP and password, plus a data file with database
passwords. Treat all of them as **leaked**.

1. **Change the VPS password** (or switch to SSH keys and disable password login).
   ```bash
   ssh user@your-vps
   passwd                                   # new strong password
   # better: add your public key to ~/.ssh/authorized_keys, then in /etc/ssh/sshd_config set
   #   PasswordAuthentication no     and     sudo systemctl restart ssh
   ```
2. **Change every database password** that was ever created from the panel:
   `sudo -u postgres psql -c "ALTER USER postgres WITH PASSWORD 'NEW-STRONG-PASSWORD';"`
3. **Close PostgreSQL to the internet** (the old code opened it to `0.0.0.0/0`):
   ```bash
   sudo ufw deny 5432/tcp
   sudo grep -n "0.0.0.0/0" /etc/postgresql/*/main/pg_hba.conf   # remove those lines, then:
   sudo -u postgres psql -c "SELECT pg_reload_conf();"
   ```
   If you need remote access, allow **one** address: set `POSTGRES_REMOTE_CIDR=203.0.113.7/32` in `server/.env`.
4. **Remove the leaked history from GitHub.** The old commits still contain the secrets, so rotating is mandatory,
   and you should also publish a clean history:
   ```bash
   rm -rf .git
   git init -b main && git add -A && git commit -m "Initial commit (clean history)"
   git remote add origin https://github.com/<you>/<repo>.git
   git push --force origin main      # or delete the GitHub repo and create a new one
   ```
5. Never commit `server/.env`, `server/data/*` or anything with passwords (they are in `.gitignore`).

## 2. Run it

Requirements: Node.js 18+.

```bash
cp server/.env.example server/.env
cd server && npm ci
npm run hash-password -- "choose a long password"   # paste the ADMIN_PASSWORD_HASH line into server/.env
npm run generate-secret                              # paste the JWT_SECRET line into server/.env
cd ..
npm run build            # builds client/dist (installs client deps)
npm start                # serves UI + API on http://127.0.0.1:5000
```

Open the URL and sign in with `ADMIN_USERNAME` / the password you hashed. Then use **Attach Real VPS** in the UI,
or fill `VPS_HOST`, `VPS_USER` and `VPS_PRIVATE_KEY_PATH` (or `VPS_PASSWORD`) in `server/.env` to connect on startup.

Development with hot reload: `npm run dev:server` and `npm run dev:client` (UI on http://localhost:3000, proxied to the API).

### Putting it on the internet

The panel can run commands on your server, so never expose it over plain HTTP.
Keep `HOST=127.0.0.1`, put nginx with HTTPS in front (`certbot --nginx`), set `TRUST_PROXY=true`,
and ideally restrict access by IP or VPN as well.

## 3. How deployments work

1. Choose **Git** (public/private repo) or **ZIP / tar.gz**.
2. Leave **Start Command** empty to auto-detect:
   `npm start` → `package.json` main/entry file → built `dist/` (`build/`, `out/`) served as a static site →
   Python `main.py`/`app.py` in a virtualenv.
3. The server runs: preflight (git/node/npm/pm2 present?) → fetch code → `.env` → install → build → start with pm2 →
   **health check on the port** → nginx (if a domain is set).
4. **Every step is checked.** A failed step marks the deployment `failed` and shows the real error and a hint.
   `healthy` is only reported when something is actually listening on the port.
5. ZIP uploads skip `node_modules`, `.git` and `.env` (they are rebuilt/created on the server).
6. Monorepos (`client/` + `server/` in one repo): deploy twice and set **Subdirectory** to `client` or `server`.
7. Your app must listen on the `PORT` environment variable (we pass the port you chose).
8. Private GitHub repo: paste a Personal Access Token (repo scope) in the token field, or use an SSH URL with a deploy key.

Deployments are saved in `server/data/deployments.json` (access tokens are never stored).

## 4. Configuration (`server/.env`)

See `server/.env.example` — every option is documented there.

## 5. Tests

```bash
npm test      # unit tests for authentication and input validation
```

## 6. Known limitations / roadmap

- Single admin user (no roles/audit log yet) and an in-memory login rate limiter.
- Dockerfile deployments run the commands you provide but are not managed by pm2 (stop/restart apply to pm2 apps).
- `/api/exec` and the terminal give the signed-in admin a full shell by design.
- Not yet included: automatic HTTPS (run certbot), rollback, GitHub webhooks, CI pipeline, container image.
