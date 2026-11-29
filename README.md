# StegoVault — GitHub Pages Deployment

## Option 1: Automatic GitHub Actions Build (Recommended)
1. Extract this archive and push all files (including `.github/workflows/deploy-pages.yml`) to a GitHub repository on the `main` branch.
2. Open **Settings → Pages** in your GitHub repository.
3. Under **Build and deployment → Source**, select **GitHub Actions**.
4. GitHub Actions will automatically build and publish the static site.

## Option 2: Local Build
```bash
npm install --legacy-peer-deps
npm run build
```
Upload the generated `dist/` folder contents directly to your `gh-pages` branch or static host.
