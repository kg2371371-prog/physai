// api/auth/verify-role.js
const crypto = require('crypto');

const loginAttempts = new Map(); // IP / userId -> { count, blockedUntil }

function checkRateLimit(key) {
  const now = Date.now();
  const record = loginAttempts.get(key) || { count: 0, blockedUntil: 0 };
  if (record.blockedUntil > now) {
    const mins = Math.ceil((record.blockedUntil - now) / 60000);
    return { allowed: false, message: `Juda ko‘p noto‘g‘ri urinish. ${mins} daqiqadan so‘ng qayta urinib ko‘ring.` };
  }
  return { allowed: true };
}

function recordFailedAttempt(key) {
  const now = Date.now();
  const record = loginAttempts.get(key) || { count: 0, blockedUntil: 0 };
  record.count += 1;
  if (record.count >= 5) {
    record.blockedUntil = now + 15 * 60 * 1000;
    record.count = 0;
  }
  loginAttempts.set(key, record);
}

function clearAttempts(key) {
  loginAttempts.delete(key);
}

function verifyTelegramInitData(initData, botToken) {
  if (!initData || !botToken) return null;
  try {
    const params = new URLSearchParams(initData);
    const hash = params.get('hash');
    if (!hash) return null;
    params.delete('hash');
    const dataCheckString = Array.from(params.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => `${k}=${v}`)
      .join('\n');
    const secretKey = crypto.createHmac('sha256', 'WebAppData').update(botToken).digest();
    const calculatedHash = crypto.createHmac('sha256', secretKey).update(dataCheckString).digest('hex');
    if (calculatedHash !== hash) return null;
    const userJson = params.get('user');
    return userJson ? JSON.parse(userJson) : null;
  } catch {
    return null;
  }
}

module.exports = async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Faqat POST so‘rov qabul qilinadi' });

  const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
  const { requestedRole, inviteCode, telegramUserId, initData } = body;

  const clientIp = (req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'unknown').toString().split(',')[0].trim();
  const rateKey = `${clientIp}_${telegramUserId || 'guest'}`;

  const limit = checkRateLimit(rateKey);
  if (!limit.allowed) {
    return res.status(429).json({ error: limit.message });
  }

  // 1. TALABA — maxsus kod talab qilinmaydi
  if (requestedRole === 'student') {
    clearAttempts(rateKey);
    return res.status(200).json({ authorized: true, role: 'student' });
  }

  // 2. USTOZ — serverdagi TEACHER_INVITE_CODE bilan tekshiriladi
  if (requestedRole === 'teacher') {
    const expectedTeacherCode = (process.env.TEACHER_INVITE_CODE || 'Ustozai2026').trim();
    if (!inviteCode || inviteCode.trim() !== expectedTeacherCode) {
      recordFailedAttempt(rateKey);
      return res.status(403).json({ error: 'Ustoz maxsus kodi noto‘g‘ri!' });
    }
    clearAttempts(rateKey);
    return res.status(200).json({ authorized: true, role: 'teacher' });
  }

  // 3. SUPER ADMIN — kod + asosiy bot egasi (Telegram Owner ID) tekshiruvi
  if (requestedRole === 'super_admin') {
    const expectedAdminCode = (process.env.SUPER_ADMIN_CODE || 'Menadmin05').trim();
    const ownerTgId = (process.env.SUPER_ADMIN_TG_ID || '').trim();
    const botToken = (process.env.TELEGRAM_BOT_TOKEN || '').trim();

    if (!inviteCode || inviteCode.trim() !== expectedAdminCode) {
      recordFailedAttempt(rateKey);
      return res.status(403).json({ error: 'Ruxsat rad etildi.' });
    }

    // Agar Telegram initData va BOT_TOKEN mavjud bo'lsa, imzoni ham tekshiramiz
    let verifiedTgId = telegramUserId ? String(telegramUserId) : '';
    if (initData && botToken) {
      const tgUser = verifyTelegramInitData(initData, botToken);
      if (!tgUser) {
        recordFailedAttempt(rateKey);
        return res.status(403).json({ error: 'Telegram autentifikatsiya imzosi tasdiqlanmadi.' });
      }
      verifiedTgId = String(tgUser.id);
    }

    // Asosiy bot egasi ID si sozlangan bo'lsa, faqat o'sha ID ga ruxsat beriladi
    if (ownerTgId && verifiedTgId !== ownerTgId) {
      recordFailedAttempt(rateKey);
      return res.status(403).json({ error: 'Super Admin huquqi faqat asosiy bot egasiga beriladi.' });
    }

    clearAttempts(rateKey);
    return res.status(200).json({ authorized: true, role: 'super_admin' });
  }

  return res.status(400).json({ error: 'Noto‘g‘ri rol so‘raldi.' });
};
