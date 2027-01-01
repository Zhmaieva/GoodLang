# GoodLang search setup

The homepage remains the trainer. `/about/` is a static public page: all content is readable without JavaScript, an account or language selection. A small optional script chooses the starting language of the example from saved preferences or browser languages; it does not fetch content. Vite builds both HTML entry points; deploy the entire `frontend/web/dist` directory, including `about/index.html`, `robots.txt` and `sitemap.xml`.

Build with the production environment (`VITE_API_BASE_URL=https://api.goodlang.app` and the existing public analytics/Stripe configuration). The local development `.env` targets localhost and must not be used for a deployment.

## After deployment

1. Check `https://goodlang.app/about/`, `/robots.txt` and `/sitemap.xml` return HTTP 200 without authentication. The About page should remain readable with JavaScript disabled.
2. Add the `goodlang.app` domain property in Google Search Console using the owner's Google account. Verify ownership with the DNS TXT record supplied by Google. No verification token is included in this repository.
3. Submit `https://goodlang.app/sitemap.xml` under Sitemaps.
4. Use URL Inspection to inspect the homepage and `/about/`, run the live URL test, then request indexing.
5. Monitor indexing and search performance. Titles, snippets and AI Overview wording are selected by Google and are not guaranteed to match the supplied metadata or change immediately.

No new runtime API calls or AI calls are introduced. Sitemap deliberately lists only the homepage and About; account, payment and personal catalogue screens are marked noindex on client navigation. Existing public rule and advertising exercise URLs retain indexable metadata. The About page reports mobile apps as coming soon; update it when they are published.
