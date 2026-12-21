import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import worker from '../src/index.js';

function database() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(readFileSync(new URL('../schema.sql', import.meta.url), 'utf8'));
  return {
    prepare(sql) {
      return { bind(...args) {
        return { run: () => sqlite.prepare(sql).run(...args), all: () => ({ results: sqlite.prepare(sql).all(...args) }) };
      } };
    },
    batch: async statements => {
      sqlite.exec('BEGIN');
      try {
        const results = statements.map(statement => statement.run());
        sqlite.exec('COMMIT');
        return results;
      } catch (error) {
        sqlite.exec('ROLLBACK');
        throw error;
      }
    },
    close: () => sqlite.close()
  };
}

test('signed paid events publish only product data, duplicates and refunds are handled', async t => {
  const DB = database();
  t.after(() => DB.close());
  const env = { DB, SHOP_DOMAIN: 'shop.myshopify.com', STOREFRONT_ORIGIN: 'https://baitandstrike.com',
    SHOPIFY_WEBHOOK_SECRET: 'test-secret', SHOPIFY_ADMIN_TOKEN: 'test-token' };
  t.mock.method(globalThis, 'fetch', async () => Response.json({ data: { nodes: [{
    id: 'gid://shopify/Product/123', title: 'Joran Test',
    onlineStoreUrl: 'https://baitandstrike.com/products/joran-test', featuredMedia: { preview: { image: { url: 'https://cdn.shopify.com/test.png' } } }
  }] } }));
  const paid = { id: '820982911946154508', updated_at: new Date().toISOString(), financial_status: 'paid',
    email: 'private@example.com', customer: { first_name: 'Private' }, line_items: [{ product_id: 123, quantity: 1 }] };
  async function send(topic, payload, valid = true) {
    const body = JSON.stringify(payload);
    const signature = createHmac('sha256', env.SHOPIFY_WEBHOOK_SECRET).update(body).digest('base64');
    return worker.fetch(new Request('https://worker.example/webhooks/shopify', { method: 'POST', body, headers: {
      'X-Shopify-Shop-Domain': env.SHOP_DOMAIN, 'X-Shopify-Topic': topic,
      'X-Shopify-Hmac-Sha256': valid ? signature : 'invalid'
    } }), env);
  }
  async function feed() {
    const response = await worker.fetch(new Request('https://worker.example/activity', { headers: { Origin: env.STOREFRONT_ORIGIN } }), env);
    return response.json();
  }
  assert.equal((await send('orders/paid', paid, false)).status, 401);
  assert.deepEqual((await feed()).items, []);
  assert.equal((await send('orders/paid', paid)).status, 200);
  assert.equal((await send('orders/paid', paid)).status, 200);
  assert.deepEqual((await feed()).items, [{ title: 'Joran Test', url: '/products/joran-test', image: 'https://cdn.shopify.com/test.png' }]);
  assert.equal((await send('refunds/create', { order_id: paid.id })).status, 200);
  assert.equal((await send('orders/paid', paid)).status, 200);
  assert.deepEqual((await feed()).items, []);
  const denied = await worker.fetch(new Request('https://worker.example/activity', { headers: { Origin: 'https://other.example' } }), env);
  assert.equal(denied.status, 403);
});
