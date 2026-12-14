import chatAgentMod from '../netlify/functions/chat-agent.js';
import notifyOrderMod from '../netlify/functions/notify-order.js';
import sendOrderEmailMod from '../netlify/functions/send-order-email.js';
import sendWaitlistEmailMod from '../netlify/functions/send-waitlist-email.js';

const { handleChatAgent } = chatAgentMod;
const { handleNotifyOrder } = notifyOrderMod;
const { handleSendOrderEmail } = sendOrderEmailMod;
const { handleSendWaitlistEmail } = sendWaitlistEmailMod;

const API_ROUTES = {
  '/api/chat-agent': handleChatAgent,
  '/.netlify/functions/chat-agent': handleChatAgent,
  '/api/notify-order': handleNotifyOrder,
  '/.netlify/functions/notify-order': handleNotifyOrder,
  '/api/send-order-email': handleSendOrderEmail,
  '/.netlify/functions/send-order-email': handleSendOrderEmail,
  '/api/send-waitlist-email': handleSendWaitlistEmail,
  '/.netlify/functions/send-waitlist-email': handleSendWaitlistEmail
};

const BLOCKED_PATHS = /^\/(admin(\.html)?|brain\.db|\.env|resend_config\.txt|scripts|data|tests|netlify)(\/|$)/i;

function buildNotFoundResponse() {
  const html = `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta name="robots" content="noindex">
  <title>Không tìm thấy trang — Men Lành</title>
  <style>
    body { margin:0; font-family: system-ui, -apple-system, sans-serif; background:#F8F4EC; color:#463528; display:grid; place-items:center; min-height:100vh; padding:24px; text-align:center; }
    .box { max-width:440px; background:#fff; padding:32px 24px; border-radius:16px; border:1px solid rgba(70,53,40,0.12); }
    h1 { color:#223623; margin:0 0 10px; font-size:24px; }
    p { margin:0 0 20px; color:#6E5A4B; line-height:1.6; }
    a { display:inline-block; background:#D49226; color:#fff; text-decoration:none; font-weight:700; padding:12px 22px; border-radius:999px; }
  </style>
</head>
<body>
  <div class="box">
    <h1>Trang này chưa có trên Men Lành</h1>
    <p>Có thể đường dẫn đã thay đổi. Bạn quay lại trang chủ để xem sữa chua Kefir thủ công mẻ mới hôm nay nhé!</p>
    <a href="/">Về trang chủ Men Lành →</a>
  </div>
</body>
</html>`;
  return new Response(html, {
    status: 404,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'X-Robots-Tag': 'noindex',
      'X-Content-Type-Options': 'nosniff'
    }
  });
}

async function adaptEventAndRun(request, handlerFn, env) {
  const body = request.method === 'GET' || request.method === 'HEAD' || request.method === 'OPTIONS'
    ? ''
    : await request.text();
  const headersObj = {};
  request.headers.forEach((value, key) => {
    headersObj[key] = value;
  });

  const result = await handlerFn(
    {
      httpMethod: request.method,
      headers: headersObj,
      body
    },
    env
  );

  return new Response(result.body || '', {
    status: result.statusCode || 200,
    headers: result.headers || { 'Content-Type': 'application/json; charset=utf-8' }
  });
}

function withSecurityHeaders(assetResponse, env) {
  const headers = new Headers(assetResponse.headers);
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  headers.set('X-Frame-Options', 'SAMEORIGIN');

  const ga4Id = String(env?.GA4_MEASUREMENT_ID || '').trim();
  const contentType = headers.get('Content-Type') || '';
  if (ga4Id && /^G-[A-Z0-9]+$/i.test(ga4Id) && contentType.includes('text/html')) {
    return injectGa4IntoHtmlResponse(assetResponse, headers, ga4Id);
  }

  return new Response(assetResponse.body, {
    status: assetResponse.status,
    statusText: assetResponse.statusText,
    headers
  });
}

async function injectGa4IntoHtmlResponse(assetResponse, headers, ga4Id) {
  const html = await assetResponse.text();
  if (html.includes(`googletagmanager.com/gtag/js?id=${ga4Id}`)) {
    return new Response(html, { status: assetResponse.status, statusText: assetResponse.statusText, headers });
  }
  const snippet = `<script async src="https://www.googletagmanager.com/gtag/js?id=${ga4Id}"></script><script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','${ga4Id}');</script>`;
  const patched = html.includes('</head>') ? html.replace('</head>', `${snippet}\n</head>`) : html;
  headers.delete('Content-Length');
  return new Response(patched, {
    status: assetResponse.status,
    statusText: assetResponse.statusText,
    headers
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const pathname = url.pathname;

    if (pathname === '/api/health') {
      return new Response(
        JSON.stringify({ status: 'ok', platform: 'cloudflare-workers', site: 'menlanh.online' }),
        {
          status: 200,
          headers: {
            'Content-Type': 'application/json; charset=utf-8',
            'Cache-Control': 'no-store'
          }
        }
      );
    }

    const apiHandler = API_ROUTES[pathname];
    if (apiHandler) {
      try {
        return await adaptEventAndRun(request, apiHandler, env);
      } catch (err) {
        console.error(JSON.stringify({ event: 'api_error', pathname, error: err.message }));
        return new Response(JSON.stringify({ error: 'Internal Server Error' }), {
          status: 500,
          headers: { 'Content-Type': 'application/json; charset=utf-8' }
        });
      }
    }

    if (BLOCKED_PATHS.test(pathname)) {
      return buildNotFoundResponse();
    }

    if (env.ASSETS) {
      const assetRes = await env.ASSETS.fetch(request);
      if (assetRes.status === 404) {
        return buildNotFoundResponse();
      }
      return withSecurityHeaders(assetRes, env);
    }

    return buildNotFoundResponse();
  }
};
