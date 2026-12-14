// Netlify Function: /.netlify/functions/notify-order
// Gửi thông báo đơn hàng mới / đã thanh toán ngay lập tức tới Email quản trị & nhân viên + Telegram

const DEFAULT_FROM_EMAIL = 'Men Lành <hello@menlanh.online>';
const DEFAULT_RECIPIENTS = ['chithanhisme@gmail.com', 'thanhhuyen4889@gmail.com'];
const DEFAULT_TELEGRAM_CHAT_ID = '428840224';

function getDefaultEnv() {
  return typeof process !== 'undefined' && process && process.env ? process.env : {};
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatVND(amount) {
  return Number(amount || 0).toLocaleString('vi-VN') + 'đ';
}

function nowVN() {
  try {
    return new Date().toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });
  } catch {
    return new Date().toISOString();
  }
}

function sanitizeResendKey(raw) {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  return (trimmed.match(/re_[A-Za-z0-9_]+/) || [trimmed])[0].replace(/[^\x20-\x7E]/g, '');
}

function parseRecipients(raw) {
  const list = String(raw || '')
    .split(/[,;\s]+/)
    .map((s) => s.trim())
    .filter((s) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s));
  return list.length > 0 ? list : DEFAULT_RECIPIENTS;
}

function normalizePhoneForLink(phone) {
  const digits = String(phone || '').replace(/[^\d+]/g, '');
  if (!digits) return '';
  if (digits.startsWith('+84')) return '0' + digits.slice(3);
  if (digits.startsWith('84') && digits.length >= 10) return '0' + digits.slice(2);
  return digits;
}

function normalizeEventType(rawType, statusText) {
  const t = String(rawType || '').trim().toLowerCase();
  const s = String(statusText || '').trim().toLowerCase();
  if (t === 'paid_order' || t === 'paid' || s.includes('đã thanh toán')) return 'paid_order';
  if (t === 'underpaid_order' || t === 'underpaid' || s.includes('thiếu tiền')) return 'underpaid_order';
  return 'new_order';
}

function buildNotificationContent(order) {
  const orderCode = String(order.order_code || 'ML').trim().toUpperCase();
  const customerName = String(order.customer_name || 'Khách hàng').trim() || 'Khách hàng';
  const phone = String(order.phone || '').trim();
  const phoneLink = normalizePhoneForLink(phone);
  const customerEmail = String(order.email || '').trim();
  const address = String(order.address || 'Chưa cung cấp').trim();
  const items = String(order.items || 'Kefir Nguyên Chất Men Lành').trim();
  const amount = Number(order.amount || 0);
  const paidAmount = Number(order.paid_amount || 0);
  const amountVnd = formatVND(amount);
  const paidVnd = formatVND(paidAmount);
  const orderDate = String(order.order_date || '').trim() || nowVN();
  const sepayRef = String(order.sepay_ref || '').trim();
  const source = String(order.source || 'Website Men Lành').trim();
  const note = String(order.note || '').trim();
  const eventType = normalizeEventType(order.event_type, order.status);

  let badgeLabel = '🆕 ĐƠN HÀNG MỚI (CHỜ THANH TOÁN)';
  let statusText = String(order.status || 'Chờ thanh toán').trim();
  let accentBg = '#FEF3C7';
  let accentColor = '#92400E';
  let subject = `[Men Lành] 🆕 Đơn mới ${amountVnd} — ${orderCode} (${customerName})`;
  let actionGuide =
    'Khách vừa tạo đơn và mở mã QR SePay. Kiểm tra đối soát tiền vào hoặc nhắn Zalo xác nhận đơn nếu sau 10 phút chưa thấy chuyển khoản.';

  if (eventType === 'paid_order') {
    badgeLabel = '💰 ĐƠN HÀNG ĐÃ THANH TOÁN SEPAY — CẦN XỬ LÝ GIAO NGAY';
    statusText = 'Đã thanh toán';
    accentBg = '#DCFCE7';
    accentColor = '#166534';
    subject = `[Men Lành] 💰 ĐÃ THANH TOÁN ${paidAmount > 0 ? paidVnd : amountVnd} — Đơn ${orderCode} (${customerName})`;
    actionGuide =
      'Tiền đã vào tài khoản qua SePay! Hãy lấy chai tươi từ ngăn mát, nhắn Zalo/gọi khách báo phí ship hỏa tốc và chốt khung giờ giao ngay nhé.';
  } else if (eventType === 'underpaid_order') {
    badgeLabel = '⚠️ ĐƠN CHUYỂN THIẾU TIỀN — CẦN LIÊN HỆ KHÁCH';
    statusText = 'Thiếu tiền';
    accentBg = '#FEE2E2';
    accentColor = '#991B1B';
    subject = `[Men Lành] ⚠️ CHUYỂN THIẾU TIỀN — Đơn ${orderCode} (${customerName})`;
    actionGuide =
      `Khách mới chuyển ${paidVnd} trên tổng đơn ${amountVnd}. Hãy nhắn Zalo/gọi ngay để hỗ trợ khách hoàn tất đơn hàng.`;
  }

  const emailHtml = `<!DOCTYPE html>
<html lang="vi">
<head><meta charset="UTF-8"><title>${escapeHtml(subject)}</title></head>
<body style="margin:0;padding:0;background:#F8F4EC;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#3B2D22;line-height:1.6;">
  <div style="max-width:620px;margin:20px auto;background:#FFFFFF;border-radius:14px;overflow:hidden;border:1px solid rgba(70,53,40,0.14);">
    <div style="background:#223623;color:#F8F4EC;padding:18px 24px;">
      <div style="font-size:19px;font-weight:700;">Men Lành · Thông báo xử lý đơn hàng</div>
      <div style="font-size:12px;color:#F8D38A;margin-top:3px;">Hệ thống báo đơn tự động từ https://menlanh.online</div>
    </div>
    <div style="padding:20px 24px;">
      <div style="background:${accentBg};color:${accentColor};padding:12px 14px;border-radius:10px;font-weight:700;font-size:14px;margin-bottom:14px;">
        ${escapeHtml(badgeLabel)}
      </div>
      <p style="margin:0 0 16px;font-size:14px;color:#4B3A2C;">${escapeHtml(actionGuide)}</p>

      <table style="width:100%;border-collapse:collapse;font-size:14px;background:#FAF6EE;border-radius:10px;overflow:hidden;">
        <tr><td style="padding:10px 14px;border-bottom:1px solid #EDE4D3;width:36%;color:#6E5A4B;"><strong>Mã đơn hàng</strong></td><td style="padding:10px 14px;border-bottom:1px solid #EDE4D3;font-weight:700;color:#223623;">${escapeHtml(orderCode)}</td></tr>
        <tr><td style="padding:10px 14px;border-bottom:1px solid #EDE4D3;color:#6E5A4B;"><strong>Trạng thái</strong></td><td style="padding:10px 14px;border-bottom:1px solid #EDE4D3;font-weight:700;color:${accentColor};">${escapeHtml(statusText)}</td></tr>
        <tr><td style="padding:10px 14px;border-bottom:1px solid #EDE4D3;color:#6E5A4B;"><strong>Thời gian</strong></td><td style="padding:10px 14px;border-bottom:1px solid #EDE4D3;">${escapeHtml(orderDate)}</td></tr>
        <tr><td style="padding:10px 14px;border-bottom:1px solid #EDE4D3;color:#6E5A4B;"><strong>Tên khách hàng</strong></td><td style="padding:10px 14px;border-bottom:1px solid #EDE4D3;font-weight:700;">${escapeHtml(customerName)}</td></tr>
        <tr><td style="padding:10px 14px;border-bottom:1px solid #EDE4D3;color:#6E5A4B;"><strong>Số điện thoại / Zalo</strong></td><td style="padding:10px 14px;border-bottom:1px solid #EDE4D3;">${phoneLink ? `<a href="tel:${escapeHtml(phoneLink)}" style="color:#1D4ED8;font-weight:700;text-decoration:none;">${escapeHtml(phone)}</a> · <a href="https://zalo.me/${escapeHtml(phoneLink)}" style="color:#0369A1;font-weight:600;">Mở Zalo</a>` : 'Chưa có'}</td></tr>
        ${customerEmail ? `<tr><td style="padding:10px 14px;border-bottom:1px solid #EDE4D3;color:#6E5A4B;"><strong>Email khách</strong></td><td style="padding:10px 14px;border-bottom:1px solid #EDE4D3;">${escapeHtml(customerEmail)}</td></tr>` : ''}
        <tr><td style="padding:10px 14px;border-bottom:1px solid #EDE4D3;color:#6E5A4B;"><strong>Địa chỉ giao hàng</strong></td><td style="padding:10px 14px;border-bottom:1px solid #EDE4D3;font-weight:600;">${escapeHtml(address)}</td></tr>
        <tr><td style="padding:10px 14px;border-bottom:1px solid #EDE4D3;color:#6E5A4B;"><strong>Sản phẩm đặt</strong></td><td style="padding:10px 14px;border-bottom:1px solid #EDE4D3;font-weight:700;color:#223623;">${escapeHtml(items)}</td></tr>
        <tr><td style="padding:10px 14px;border-bottom:1px solid #EDE4D3;color:#6E5A4B;"><strong>Tổng tiền sữa</strong></td><td style="padding:10px 14px;border-bottom:1px solid #EDE4D3;font-weight:700;color:#B45309;font-size:15px;">${escapeHtml(amountVnd)}</td></tr>
        ${paidAmount > 0 ? `<tr><td style="padding:10px 14px;border-bottom:1px solid #EDE4D3;color:#6E5A4B;"><strong>Số tiền đã nhận</strong></td><td style="padding:10px 14px;border-bottom:1px solid #EDE4D3;font-weight:700;color:#166534;">${escapeHtml(paidVnd)}</td></tr>` : ''}
        ${sepayRef ? `<tr><td style="padding:10px 14px;border-bottom:1px solid #EDE4D3;color:#6E5A4B;"><strong>Mã GD SePay</strong></td><td style="padding:10px 14px;border-bottom:1px solid #EDE4D3;">${escapeHtml(sepayRef)}</td></tr>` : ''}
        <tr><td style="padding:10px 14px;border-bottom:1px solid #EDE4D3;color:#6E5A4B;"><strong>Nguồn đặt</strong></td><td style="padding:10px 14px;border-bottom:1px solid #EDE4D3;">${escapeHtml(source)}</td></tr>
        <tr><td style="padding:10px 14px;color:#6E5A4B;"><strong>Ghi chú</strong></td><td style="padding:10px 14px;">${escapeHtml(note || 'Không có')}</td></tr>
      </table>

      <p style="margin:16px 0 0;font-size:12px;color:#6E5A4B;">
        Lưu ý: Đơn hàng đã được lưu đồng thời tại Google Sheet <strong>Đơn hàng Men Lành</strong>.
      </p>
    </div>
  </div>
</body>
</html>`;

  const telegramLines = [
    `<b>${escapeHtml(badgeLabel)}</b>`,
    '',
    `🧾 <b>Mã đơn:</b> <code>${escapeHtml(orderCode)}</code>`,
    `📌 <b>Trạng thái:</b> ${escapeHtml(statusText)}`,
    `🕒 <b>Thời gian:</b> ${escapeHtml(orderDate)}`,
    `👤 <b>Khách hàng:</b> ${escapeHtml(customerName)}`,
    `📞 <b>SĐT/Zalo:</b> ${phone ? `<code>${escapeHtml(phone)}</code>` : 'Chưa có'}`,
    customerEmail ? `✉️ <b>Email:</b> ${escapeHtml(customerEmail)}` : '',
    `📍 <b>Địa chỉ:</b> ${escapeHtml(address)}`,
    `🥛 <b>Sản phẩm:</b> ${escapeHtml(items)}`,
    `💵 <b>Tổng tiền sữa:</b> <b>${escapeHtml(amountVnd)}</b>`,
    paidAmount > 0 ? `✅ <b>Đã nhận:</b> <b>${escapeHtml(paidVnd)}</b>` : '',
    sepayRef ? `🏦 <b>Mã GD SePay:</b> <code>${escapeHtml(sepayRef)}</code>` : '',
    `🌐 <b>Nguồn:</b> ${escapeHtml(source)}`,
    note ? `📝 <b>Ghi chú:</b> ${escapeHtml(note)}` : '',
    '',
    `👉 <i>${escapeHtml(actionGuide)}</i>`
  ].filter((line, idx, arr) => line !== '' || (idx > 0 && arr[idx - 1] !== ''));

  return {
    eventType,
    orderCode,
    subject,
    emailHtml,
    telegramHtml: telegramLines.join('\n')
  };
}

async function sendOrderAlert(order, fetchImpl = fetch, env = getDefaultEnv()) {
  const safeEnv = env || getDefaultEnv();
  const fromEmail = String(safeEnv.RESEND_FROM_EMAIL || DEFAULT_FROM_EMAIL).trim();
  const content = buildNotificationContent(order || {});
  const recipients = parseRecipients(safeEnv.ORDER_NOTIFY_EMAILS);
  const resendKey = sanitizeResendKey(safeEnv.RESEND_API_KEY);
  const tgToken = String(safeEnv.TELEGRAM_BOT_TOKEN || '').trim();
  const tgChatId = String(safeEnv.TELEGRAM_CHAT_ID || DEFAULT_TELEGRAM_CHAT_ID).trim();

  const result = {
    order_code: content.orderCode,
    event_type: content.eventType,
    email: { sent: false, recipients, error: null },
    telegram: { sent: false, chat_id: tgChatId, error: null }
  };

  if (resendKey) {
    try {
      const res = await fetchImpl('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resendKey}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          from: fromEmail,
          to: recipients,
          subject: content.subject,
          html: content.emailHtml
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.message || data.error || `Resend HTTP ${res.status}`);
      }
      result.email.sent = true;
      result.email.id = data.id || null;
    } catch (err) {
      result.email.error = err.message;
    }
  } else {
    result.email.error = 'RESEND_API_KEY not configured';
  }

  if (tgToken && tgChatId) {
    try {
      const res = await fetchImpl(`https://api.telegram.org/bot${tgToken}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: tgChatId,
          text: content.telegramHtml,
          parse_mode: 'HTML',
          disable_web_page_preview: true
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.ok === false) {
        throw new Error(data.description || `Telegram HTTP ${res.status}`);
      }
      result.telegram.sent = true;
    } catch (err) {
      result.telegram.error = err.message;
    }
  } else {
    result.telegram.error = 'TELEGRAM_BOT_TOKEN not configured';
  }

  return result;
}

async function handleNotifyOrder(event, env = getDefaultEnv()) {
  const headers = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Content-Type': 'application/json; charset=utf-8'
  };

  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 204, headers, body: '' };
  }
  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, headers, body: JSON.stringify({ error: 'Method Not Allowed' }) };
  }

  let body;
  try {
    body = JSON.parse(event.body || '{}');
  } catch {
    return { statusCode: 400, headers, body: JSON.stringify({ error: 'Invalid JSON' }) };
  }

  if (!body || (!body.order_code && !body.customer_name && !body.phone)) {
    return { statusCode: 400, headers, body: JSON.stringify({ error: 'Thiếu thông tin đơn hàng.' }) };
  }

  const result = await sendOrderAlert(body, fetch, env);
  return {
    statusCode: 200,
    headers,
    body: JSON.stringify({ status: 'ok', ...result })
  };
}

exports.handler = (event) => handleNotifyOrder(event, getDefaultEnv());
exports.handleNotifyOrder = handleNotifyOrder;
exports.sendOrderAlert = sendOrderAlert;
exports._internals = {
  DEFAULT_RECIPIENTS,
  DEFAULT_TELEGRAM_CHAT_ID,
  sanitizeResendKey,
  parseRecipients,
  normalizePhoneForLink,
  normalizeEventType,
  buildNotificationContent
};
