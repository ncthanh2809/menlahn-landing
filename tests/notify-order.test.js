const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const {
  handler,
  sendOrderAlert,
  _internals: {
    DEFAULT_RECIPIENTS,
    DEFAULT_TELEGRAM_CHAT_ID,
    parseRecipients,
    normalizeEventType,
    buildNotificationContent
  }
} = require('../netlify/functions/notify-order.js');

test('notify-order defaults to chithanhisme@gmail.com and thanhhuyen4889@gmail.com + owner Telegram ID', () => {
  assert.deepEqual(DEFAULT_RECIPIENTS, ['chithanhisme@gmail.com', 'thanhhuyen4889@gmail.com']);
  assert.equal(DEFAULT_TELEGRAM_CHAT_ID, '428840224');
  assert.deepEqual(parseRecipients(''), DEFAULT_RECIPIENTS);
  assert.deepEqual(parseRecipients('a@example.com, b@example.com'), ['a@example.com', 'b@example.com']);
});

test('buildNotificationContent includes full order details for both new_order and paid_order', () => {
  const newOrder = buildNotificationContent({
    event_type: 'new_order',
    order_code: 'ML982276',
    customer_name: 'Thủy Tiên',
    phone: '0985599027',
    address: '506/10 đường 3/2, Phường Diên Hồng, HCM',
    items: '2x Chai 1 Lít',
    amount: 140000,
    note: 'Giao chiều',
    source: 'Landing Page'
  });
  assert.equal(newOrder.eventType, 'new_order');
  assert.match(newOrder.subject, /ML982276/);
  assert.match(newOrder.subject, /Thủy Tiên/);
  assert.match(newOrder.emailHtml, /0985599027/);
  assert.match(newOrder.emailHtml, /506\/10 đường 3\/2/);
  assert.match(newOrder.emailHtml, /2x Chai 1 Lít/);
  assert.match(newOrder.emailHtml, /140\.000đ/);
  assert.match(newOrder.emailHtml, /Giao chiều/);
  assert.match(newOrder.telegramHtml, /ML982276/);
  assert.match(newOrder.telegramHtml, /0985599027/);

  assert.equal(normalizeEventType('', 'Đã thanh toán'), 'paid_order');
  const paidOrder = buildNotificationContent({
    event_type: 'paid_order',
    order_code: 'ML982276',
    customer_name: 'Thủy Tiên',
    phone: '0985599027',
    address: '506/10 đường 3/2, HCM',
    items: '2x Chai 1 Lít',
    amount: 140000,
    paid_amount: 140000
  });
  assert.match(paidOrder.subject, /ĐÃ THANH TOÁN/);
  assert.match(paidOrder.telegramHtml, /ĐÃ THANH TOÁN SEPAY/);
});

test('sendOrderAlert dispatches to both Resend recipients and Telegram when configured', async () => {
  const calls = [];
  const mockFetch = async (url, init) => {
    calls.push({ url, body: JSON.parse(init.body) });
    return {
      ok: true,
      json: async () => ({ ok: true, id: 'email_123' })
    };
  };

  const res = await sendOrderAlert(
    {
      event_type: 'paid_order',
      order_code: 'ML123456',
      customer_name: 'Chị Lan',
      phone: '0909123456',
      address: '123 Lê Lợi, Q1, HCM',
      items: '1x Chai 1 Lít',
      amount: 70000,
      paid_amount: 70000
    },
    mockFetch,
    {
      RESEND_API_KEY: 're_test_key_123',
      TELEGRAM_BOT_TOKEN: '123456:TEST_TOKEN',
      TELEGRAM_CHAT_ID: '428840224'
    }
  );

  assert.equal(res.email.sent, true);
  assert.equal(res.telegram.sent, true);
  assert.equal(calls.length, 2);
  assert.equal(calls[0].url, 'https://api.resend.com/emails');
  assert.deepEqual(calls[0].body.to, ['chithanhisme@gmail.com', 'thanhhuyen4889@gmail.com']);
  assert.match(calls[1].url, /api\.telegram\.org\/bot123456:TEST_TOKEN\/sendMessage/);
  assert.equal(calls[1].body.chat_id, '428840224');
});

test('handler handles CORS and rejects empty payload', async () => {
  const opt = await handler({ httpMethod: 'OPTIONS' });
  assert.equal(opt.statusCode, 204);

  const bad = await handler({ httpMethod: 'POST', body: JSON.stringify({}) });
  assert.equal(bad.statusCode, 400);
});

test('thanh-toan/index.html, index.html, and sepay-google-sheets-script.js have valid JS syntax, SEO tags, and notify wiring', () => {
  for (const rel of ['index.html', 'thanh-toan/index.html']) {
    const html = fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');
    assert.ok(html.includes('/api/notify-order'), `${rel} missing /api/notify-order integration`);
    assert.ok(html.includes('rel="canonical"'), `${rel} missing canonical tag`);
    assert.ok(html.includes('property="og:title"'), `${rel} missing Open Graph title`);
    assert.equal(html.includes('data-netlify="true"'), false, `${rel} should no longer depend on Netlify Forms`);
    const scriptBlocks = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
    assert.ok(scriptBlocks.length >= 1, `${rel} missing script blocks`);
    for (const code of scriptBlocks) {
      new vm.Script(code);
    }
  }

  const gas = fs.readFileSync(path.join(__dirname, '..', 'sepay-google-sheets-script.js'), 'utf8');
  new vm.Script(gas);
  assert.ok(gas.includes('chithanhisme@gmail.com,thanhhuyen4889@gmail.com'), 'GAS missing target emails');
  assert.ok(gas.includes('notifyOrder_'), 'GAS missing notifyOrder_ helper');
});

test('worker.mjs routes /api/health, injects GA4 when configured, blocks sensitive paths, and build-web.mjs builds clean dist/', async () => {
  const { buildDist } = await import('../scripts/build-web.mjs');
  buildDist();
  const distDir = path.join(__dirname, '..', 'dist');
  assert.ok(fs.existsSync(path.join(distDir, 'index.html')), 'dist/index.html missing');
  assert.ok(fs.existsSync(path.join(distDir, 'thanh-toan', 'index.html')), 'dist/thanh-toan/index.html missing');
  assert.ok(fs.existsSync(path.join(distDir, 'kien-thuc', 'index.html')), 'dist/kien-thuc/index.html missing');
  for (const slug of ['mua-sua-chua-kefir-tphcm', 'sua-chua-kefir-gia-bao-nhieu', 'so-sanh-sua-chua-kefir-va-sua-chua-thuong']) {
    const artPath = path.join(distDir, 'kien-thuc', slug, 'index.html');
    assert.ok(fs.existsSync(artPath), `${slug} missing in dist/`);
    const artHtml = fs.readFileSync(artPath, 'utf8');
    assert.ok(artHtml.includes('G-ND4R6FXYCL'), `${slug} missing GA4`);
    assert.ok(artHtml.includes('application/ld+json'), `${slug} missing JSON-LD`);
    assert.equal(/(chuyên gia|chuyển đổi|đột phá|đá gel)/i.test(artHtml), false, `${slug} contains forbidden words`);
  }
  assert.ok(fs.existsSync(path.join(distDir, 'hero-kefir.webp')), 'dist/hero-kefir.webp missing');
  assert.ok(fs.existsSync(path.join(distDir, 'robots.txt')), 'dist/robots.txt missing');
  assert.ok(fs.existsSync(path.join(distDir, 'sitemap.xml')), 'dist/sitemap.xml missing');
  assert.equal(fs.existsSync(path.join(distDir, '.env')), false, 'dist/ must never contain .env');
  assert.equal(fs.existsSync(path.join(distDir, 'brain.db')), false, 'dist/ must never contain brain.db');

  const workerMod = await import('../src/worker.mjs');
  const worker = workerMod.default;
  const healthRes = await worker.fetch(new Request('https://menlanh.online/api/health'), {});
  assert.equal(healthRes.status, 200);
  const healthJson = await healthRes.json();
  assert.equal(healthJson.platform, 'cloudflare-workers');

  const blockedRes = await worker.fetch(new Request('https://menlanh.online/brain.db'), {});
  assert.equal(blockedRes.status, 404);

  const mockAssets = {
    fetch: async () => new Response('<html><head></head><body>OK</body></html>', {
      status: 200,
      headers: { 'Content-Type': 'text/html; charset=utf-8' }
    })
  };
  const gaRes = await worker.fetch(new Request('https://menlanh.online/'), {
    ASSETS: mockAssets,
    GA4_MEASUREMENT_ID: 'G-TEST12345'
  });
  const gaHtml = await gaRes.text();
  assert.match(gaHtml, /googletagmanager\.com\/gtag\/js\?id=G-TEST12345/);
});
