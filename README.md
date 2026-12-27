# LumaClear Studio

A 100% client-side dark-mode video watermark removal studio and analytics dashboard powered by WebCodecs, Web Workers, and Mediabunny MP4 processing.

No backend server, database, API keys, or environment variables are required to run or deploy this app. All video processing and workspace records stay locally in the user's browser.

## Requirements

- **Build environment**: Node.js `20+` (Node `22` recommended)
- **Browser support for video export**: Desktop Chrome or Edge (WebCodecs `VideoDecoder` / `VideoEncoder`). All dashboard, team, integrations, and reporting views work in every modern browser.

## Local Development

```bash
npm install
npm run dev
```

Build and preview the production static bundle:

```bash
npm run build
npm run preview
```

Type-check:

```bash
npm run lint
```

## Subpath & Root Domain Support

Builds default to a relative base path (`./`), so the same `dist/` folder works on both root domains (`https://studio.example.com/`) and subpaths (`https://user.github.io/repo-name/`).

If your host requires an explicit path prefix, pass `VITE_BASE_PATH` at build time:

```bash
VITE_BASE_PATH=/lumaclear/ npm run build
```

## Deploy Anywhere

### Vercel

Included config: `vercel.json`

1. Push this repository to GitHub, GitLab, or Bitbucket.
2. Import the project in **Vercel**.
3. Leave environment variables empty and deploy — Vercel automatically detects Vite, runs `npm run build`, and serves `dist/` with SPA rewrites and caching headers.

CLI alternative:

```bash
npx vercel --prod
```

### Netlify

Included configs: `netlify.toml`, `public/_redirects`, `public/_headers`

1. Connect the repository in **Netlify**.
2. Settings are pre-configured (`npm run build`, publish directory `dist`, Node 22).
3. Deploy with no environment variables required.

### Cloudflare Pages

Included configs: `public/_redirects`, `public/_headers`

1. Create a new **Pages** project in Cloudflare and connect the repository.
2. Set:
   - **Framework preset**: `Vite`
   - **Build command**: `npm run build`
   - **Build output directory**: `dist`
3. Deploy. Cloudflare automatically applies `_redirects` (SPA fallback) and `_headers` (caching and security headers).

### GitHub Pages

Included configs: `.github/workflows/deploy-pages.yml`, `public/.nojekyll`

1. Push this repository to GitHub with default branch `main`.
2. In your repository settings, open **Settings → Pages** and set **Source** to **GitHub Actions**.
3. Every push to `main` (or manual run under **Actions**) builds with relative paths and publishes automatically.

### Docker / Self-Hosted Nginx

Included configs: `Dockerfile`, `nginx.conf`, `docker-compose.yml`, `.dockerignore`

Run with Docker Compose (available at `http://localhost:8080`):

```bash
docker compose up --build -d
```

Or build and run the image directly:

```bash
docker build -t lumaclear-studio .
docker run -p 8080:80 lumaclear-studio
```

### Any Other Static Host (S3, Caddy, Apache, Firebase Hosting, etc.)

Run `npm run build` and upload the contents of `dist/` to your static host. No server-side runtime is needed—just serve `index.html` as the fallback for unknown routes if using custom sub-routes.
