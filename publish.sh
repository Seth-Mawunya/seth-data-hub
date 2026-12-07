#!/usr/bin/env bash
# Publishes the site to sethdatahub.pages.dev (Cloudflare) and GitHub Pages.
set -e
cd "$(dirname "$0")"
OUT="$(mktemp -d)"
cp -r index.html admin.html manifest.webmanifest sw.js qr.js robots.txt sitemap.xml googled1f1626b9e7ee1a1.html _redirects _headers img icons "$OUT"/
(cd "$OUT/.." && npx -y wrangler@4 pages deploy "$OUT" --project-name sethdatahub --branch main --commit-dirty=true)
git push -q origin main
