# BNS purchase activity

This Worker receives Shopify paid, cancelled and refund webhooks. It stores only public product details, an internal order ID and a timestamp in D1. The public feed contains no customer names, addresses, emails or order IDs. Products are shown for up to seven days after the paid event. Any refund or cancellation removes the order's products from the feed.

## Setup

1. Create or use a Shopify app installed on the BNS store with read_orders and read_products access. Use that app's Admin API access token and client secret. Check Shopify's protected customer data requirements for the app.
2. In this directory run `npm install`, then create a D1 database with `npx wrangler d1 create bns-purchase-activity`. Put its ID in `wrangler.jsonc`. Confirm SHOP_DOMAIN and STOREFRONT_ORIGIN match the store.
3. Initialize the database with `npx wrangler d1 execute bns-purchase-activity --remote --file=schema.sql`.
4. Set secrets with `npx wrangler secret put SHOPIFY_ADMIN_TOKEN` and `npx wrangler secret put SHOPIFY_WEBHOOK_SECRET`. The latter is the same app's client secret. Deploy with `npx wrangler deploy`.
5. Set SHOP_DOMAIN, SHOPIFY_ADMIN_TOKEN and WORKER_ORIGIN in the environment and run `node register-webhooks.mjs`. WORKER_ORIGIN is the deployed HTTPS origin. The script registers the three topics for this app and skips existing matching subscriptions. Remove the token from the shell environment afterward.
6. In the Shopify theme editor open Theme settings → Aktivitas pembelian. Set the feed URL to the Worker origin followed by /activity, then enable the feature. Test with a new paid order and verify the feed before publishing.

The feed starts empty and only fills from new paid webhooks. It stays hidden when empty or unavailable. No historical orders are imported. The popup starts after 12 seconds, lasts 6 seconds, and can show up to three times per browser session. Closing it dismisses it for the session.

Use a development store for webhook tests. Check Worker logs and Shopify delivery status if the feed remains empty. Shopify webhooks may be delayed; the feed is cached for up to 60 seconds. Remove subscriptions and delete the Worker and D1 database when decommissioning. Production apps must meet Shopify's applicable privacy and compliance requirements.

Run local tests with `npm test` on Node 24 or later. Tests use SQLite and mocked Shopify responses; they do not verify a deployed Cloudflare or Shopify environment.
