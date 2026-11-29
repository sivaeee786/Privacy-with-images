# StegoVault — GitHub Pages & Android APK Deployment

## Option 1: Automatic GitHub Actions Build (Recommended)
1. Extract this archive and push all files (including `.github/workflows/`) to a GitHub repository on the `main` branch.
2. Open **Settings → Pages** in your GitHub repository.
3. Under **Build and deployment → Source**, select **GitHub Actions**.
4. GitHub Actions will automatically:
   - Build and publish the static web app to GitHub Pages (`Deploy StegoVault to GitHub Pages`).
   - Run the Android unit tests and compile an installable debug APK (`Build StegoVault Android APK`).
5. To download the Android APK, open **Actions → Build StegoVault Android APK → latest run → Artifacts → StegoVault-Android-APK**.

## Option 2: Local Web Build
```bash
npm install --legacy-peer-deps
npm run build
```
Upload the generated `dist/` folder contents directly to your `gh-pages` branch or static host.
