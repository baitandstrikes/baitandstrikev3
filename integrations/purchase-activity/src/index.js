const RETENTION_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_BODY = 2 * 1024 * 1024;
const API_VERSION = '2026-10';

async function readLimited(request) {
  const reader = request.body?.getReader();
  if (!reader) return new Uint8Array();
  const chunks = [];
  let length = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    length += value.byteLength;
    if (length > MAX_BODY) {
      await reader.cancel();
      throw new Error('body too large');
    }
    chunks.push(value);
  }
  const result = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return result;
}

async function validSignature(body, signature, secret) {
  if (!signature || !secret) return false;
  try {
    const bytes = Uint8Array.from(atob(signature), c => c.charCodeAt(0));
    const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret),
      { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
    return await crypto.subtle.verify('HMAC', key, bytes, body);
  } catch {
    return false;
  }
}

function parseWebhook(body) {
  const text = new TextDecoder().decode(body);
  return JSON.parse(text.replace(/("(?:id|product_id|order_id)"\s*:\s*)(\d{16,})(?=\s*[,}])/g, '$1"$2"'));
}

async function publicProducts(ids, env) {
  if (!ids.length) return [];
  const response = await fetch(`https://${env.SHOP_DOMAIN}/admin/api/${API_VERSION}/graphql.json`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Shopify-Access-Token': env.SHOPIFY_ADMIN_TOKEN },
    body: JSON.stringify({
      query: 'query Products($ids: [ID!]!) { nodes(ids: $ids) { ... on Product { id title onlineStoreUrl featuredMedia { preview { image { url } } } } } }',
      variables: { ids: ids.map(id => `gid://shopify/Product/${id}`) }
    })
  });
  if (!response.ok) throw new Error('product lookup failed');
  const result = await response.json();
  if (result.errors || !result.data?.nodes) throw new Error('product lookup failed');
  return result.data.nodes.flatMap(product => {
    if (!product?.onlineStoreUrl || !product.featuredMedia?.preview?.image?.url) return [];
    const url = new URL(product.onlineStoreUrl);
    const image = new URL(product.featuredMedia.preview.image.url);
    if (url.origin !== env.STOREFRONT_ORIGIN || !url.pathname.startsWith('/products/') || image.protocol !== 'https:') return [];
    return [{ id: product.id, title: product.title, url: url.pathname, image: image.href }];
  });
}

async function receiveWebhook(request, env) {
  if (request.headers.get('X-Shopify-Shop-Domain') !== env.SHOP_DOMAIN) return new Response(null, { status: 401 });
  const topic = request.headers.get('X-Shopify-Topic');
  if (!['orders/paid', 'orders/cancelled', 'refunds/create'].includes(topic)) return new Response(null, { status: 400 });
  let body;
  try { body = await readLimited(request); } catch { return new Response(null, { status: 413 }); }
  if (!await validSignature(body, request.headers.get('X-Shopify-Hmac-Sha256'), env.SHOPIFY_WEBHOOK_SECRET)) {
    return new Response(null, { status: 401 });
  }
  let order;
  try { order = parseWebhook(body); } catch { return new Response(null, { status: 400 }); }
  const orderId = String(topic === 'refunds/create' ? order.order_id ?? '' : order.id ?? '');
  if (!/^\d+$/.test(orderId)) return new Response(null, { status: 400 });
  if (topic !== 'orders/paid' || order.cancelled_at || order.financial_status === 'refunded' || order.financial_status === 'partially_refunded') {
    await env.DB.batch([
      env.DB.prepare('INSERT OR REPLACE INTO blocked_orders (order_id, blocked_at) VALUES (?, ?)').bind(orderId, Date.now()),
      env.DB.prepare('DELETE FROM activity WHERE order_id = ?').bind(orderId)
    ]);
    return new Response(null, { status: 200 });
  }
  if (order.test || order.financial_status !== 'paid') return new Response(null, { status: 200 });
  const paidAt = Date.parse(order.updated_at || order.processed_at || '');
  if (!Number.isFinite(paidAt) || paidAt > Date.now() + 300000 || paidAt < Date.now() - RETENTION_MS) {
    return new Response(null, { status: 200 });
  }
  const ids = [...new Set((Array.isArray(order.line_items) ? order.line_items : [])
    .filter(item => item.product_id && item.quantity > 0).map(item => String(item.product_id)))]
    .filter(id => /^\d+$/.test(id)).slice(0, 5);
  const products = await publicProducts(ids, env);
  if (products.length) {
    await env.DB.batch(products.map(product => env.DB.prepare(
      'INSERT OR IGNORE INTO activity (order_id, product_id, title, url, image, paid_at) SELECT ?, ?, ?, ?, ?, ? WHERE NOT EXISTS (SELECT 1 FROM blocked_orders WHERE order_id = ?)'
    ).bind(orderId, product.id, product.title, product.url, product.image, paidAt, orderId)));
  }
  return new Response(null, { status: 200 });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    try {
      if (url.pathname === '/webhooks/shopify' && request.method === 'POST') return await receiveWebhook(request, env);
      if (url.pathname === '/activity' && request.method === 'GET') {
        const origin = request.headers.get('Origin');
        if (origin && origin !== env.STOREFRONT_ORIGIN) return new Response(null, { status: 403 });
        const rows = await env.DB.prepare(
          'SELECT title, url, image FROM activity WHERE paid_at >= ? ORDER BY paid_at DESC LIMIT 30'
        ).bind(Date.now() - RETENTION_MS).all();
        const unique = [...new Map(rows.results.map(item => [item.url, item])).values()];
        return Response.json({ items: unique }, { headers: {
          'Access-Control-Allow-Origin': env.STOREFRONT_ORIGIN,
          'Vary': 'Origin',
          'Cache-Control': 'public, max-age=60'
        } });
      }
      return new Response(null, { status: 404 });
    } catch {
      console.error(JSON.stringify({ message: 'Purchase activity request failed', path: url.pathname }));
      return new Response(null, { status: 500 });
    }
  },
  async scheduled(_event, env) {
    const cutoff = Date.now() - RETENTION_MS;
    await env.DB.batch([
      env.DB.prepare('DELETE FROM activity WHERE paid_at < ?').bind(cutoff),
      env.DB.prepare('DELETE FROM blocked_orders WHERE blocked_at < ?').bind(cutoff)
    ]);
  }
};
