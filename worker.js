const ADMIN_SECRET = "SFREM_ADMIN_2026_CHANGE_ME"; // غيّر هذا الرمز إلى رمزك السري الخاص
const MAIN_DOMAIN = "sfrem.site";
const RESERVED_SLUGS = new Set([
  "api",
  "u",
  "admin",
  "create",
  "edit",
  "assets",
  "static"
]);

const CONTACT_LINKS = {
  discord: "https://discord.gg/hk7mgy2kqT",
  telegram: "https://t.me/sefirem",
  whatsappNumber: "+447450338193",
  whatsappDisplay: "+44 7450 338193"
};

const THEMES = {
  gold: {
    primary: "#d4af37",
    light: "#f3e5ab",
    glow: "rgba(212, 175, 55, 0.45)",
    border: "rgba(212, 175, 55, 0.28)",
    btnGrad: "linear-gradient(135deg, #b8860b, #d4af37)",
    btnText: "#09090b"
  },
  purple: {
    primary: "#a855f7",
    light: "#e9d5ff",
    glow: "rgba(168, 85, 247, 0.45)",
    border: "rgba(168, 85, 247, 0.30)",
    btnGrad: "linear-gradient(135deg, #7e22ce, #a855f7)",
    btnText: "#ffffff"
  },
  cyan: {
    primary: "#22d3ee",
    light: "#cffafe",
    glow: "rgba(34, 211, 238, 0.42)",
    border: "rgba(34, 211, 238, 0.28)",
    btnGrad: "linear-gradient(135deg, #0891b2, #22d3ee)",
    btnText: "#061318"
  },
  crimson: {
    primary: "#ef4444",
    light: "#fecaca",
    glow: "rgba(239, 68, 68, 0.42)",
    border: "rgba(239, 68, 68, 0.28)",
    btnGrad: "linear-gradient(135deg, #b91c1c, #ef4444)",
    btnText: "#ffffff"
  },
  classic: {
    primary: "#ffffff",
    light: "#f4f4f5",
    glow: "rgba(255, 255, 255, 0.35)",
    border: "rgba(255, 255, 255, 0.20)",
    btnGrad: "linear-gradient(135deg, #d4d4d8, #ffffff)",
    btnText: "#09090b"
  }
};

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store"
    }
  });
}

function htmlResponse(html, status = 200) {
  return new Response(html, {
    status,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store"
    }
  });
}

function sanitizeSlug(raw) {
  return String(raw || "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9-]/g, "")
    .replace(/^-+|-+$/g, "")
    .slice(0, 28);
}

function isSafeUrl(url) {
  if (!url) return false;
  try {
    const u = new URL(String(url).trim());
    return u.protocol === "https:" || u.protocol === "http:";
  } catch {
    return false;
  }
}

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

async function sha256Hex(text) {
  const buf = new TextEncoder().encode(text);
  const hash = await crypto.subtle.digest("SHA-256", buf);
  return Array.from(new Uint8Array(hash))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function parseRoute(request) {
  const url = new URL(request.url);
  const pathname = url.pathname;

  if (pathname.startsWith("/api/")) {
    return { type: "api", pathname, url };
  }

  const match = pathname.match(/^\/u\/([a-z0-9-]+)\/?$/i);
  if (match) {
    return { type: "profile", username: sanitizeSlug(match[1]) };
  }

  return { type: "builder" };
}
async function handleApi(request, env, pathname) {
  if (request.method !== "POST") {
    return jsonResponse({ ok: false, error: "Method not allowed" }, 405);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ ok: false, error: "Invalid JSON body" }, 400);
  }

  if (pathname === "/api/admin/create-code") {
    const adminKey = String(body.adminKey || "");
    if (!ADMIN_SECRET || adminKey !== ADMIN_SECRET) {
      return jsonResponse({ ok: false, error: "رمز الإدارة غير صحيح" }, 401);
    }

    const maxProfiles = Math.max(1, Math.min(50, parseInt(body.maxProfiles || body.maxSubdomains || 1, 10)));
    const customCode = String(body.code || "")
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9_-]/g, "");

    const code =
      customCode ||
      "SFM-" + crypto.randomUUID().replace(/-/g, "").slice(0, 8).toUpperCase();

    const codeKey = `code:${code}`;
    const existing = await env.BIO_KV.get(codeKey, { type: "json" });
    if (existing) {
      return jsonResponse({ ok: false, error: "هذا الكود موجود مسبقاً" }, 409);
    }

    const record = {
      code,
      maxProfiles,
      usedCount: 0,
      createdUsernames: [],
      createdAt: Date.now(),
      active: true
    };
    await env.BIO_KV.put(codeKey, JSON.stringify(record));
    return jsonResponse({ ok: true, codeRecord: record });
  }

  if (pathname === "/api/admin/overview") {
    const adminKey = String(body.adminKey || "");
    if (!ADMIN_SECRET || adminKey !== ADMIN_SECRET) {
      return jsonResponse({ ok: false, error: "رمز الإدارة غير صحيح" }, 401);
    }

    const codesList = await env.BIO_KV.list({ prefix: "code:" });
    const profilesList = await env.BIO_KV.list({ prefix: "profile:" });

    const codes = [];
    for (const k of codesList.keys) {
      const val = await env.BIO_KV.get(k.name, { type: "json" });
      if (val) codes.push(val);
    }

    const profiles = [];
    for (const k of profilesList.keys) {
      const val = await env.BIO_KV.get(k.name, { type: "json" });
      if (val) {
        profiles.push({
          username: val.username,
          url: `https://${MAIN_DOMAIN}/u/${val.username}`,
          displayName: val.displayName,
          codeUsed: val.codeUsed,
          updatedAt: val.updatedAt
        });
      }
    }

    return jsonResponse({ ok: true, codes, profiles });
  }

  if (pathname === "/api/admin/delete-profile") {
    const adminKey = String(body.adminKey || "");
    if (!ADMIN_SECRET || adminKey !== ADMIN_SECRET) {
      return jsonResponse({ ok: false, error: "رمز الإدارة غير صحيح" }, 401);
    }
    const username = sanitizeSlug(body.username);
    if (!username) return jsonResponse({ ok: false, error: "اسم غير صالح" }, 400);
    await env.BIO_KV.delete(`profile:${username}`);
    return jsonResponse({ ok: true });
  }

  if (pathname === "/api/save-profile") {
    const mode = body.mode === "update" ? "update" : "create";
    const username = sanitizeSlug(body.username);
    const editPin = String(body.editPin || "").trim();

    if (!username || username.length < 2) {
      return jsonResponse({
        ok: false,
        error: "اكتب اسم رابط صحيح (حروف إنجليزية وأرقام فقط، حرفين على الأقل)"
      }, 400);
    }
    if (RESERVED_SLUGS.has(username)) {
      return jsonResponse({
        ok: false,
        error: "هذا الاسم محجوز للنظام، اختر اسماً آخر"
      }, 400);
    }
    if (editPin.length < 4) {
      return jsonResponse({
        ok: false,
        error: "اكتب كلمة مرور للتعديل (4 أحرف أو أرقام على الأقل)"
      }, 400);
    }

    const profileKey = `profile:${username}`;
    const existingProfile = await env.BIO_KV.get(profileKey, { type: "json" });
    const pinHash = await sha256Hex(`${username}:${editPin}`);

    let codeUsed = existingProfile?.codeUsed || "";

    if (mode === "create") {
      if (existingProfile) {
        return jsonResponse({
          ok: false,
          error: `الرابط (${MAIN_DOMAIN}/u/${username}) مستهلك ومحجوز مسبقاً`
        }, 409);
      }

      const rawCode = String(body.code || "").trim().toUpperCase();
      if (!rawCode) {
        return jsonResponse({
          ok: false,
          error: "يرجى إدخال كود اشتراك صالح"
        }, 400);
      }

      const codeKey = `code:${rawCode}`;
      const codeRecord = await env.BIO_KV.get(codeKey, { type: "json" });

      if (!codeRecord || codeRecord.active === false) {
        return jsonResponse({
          ok: false,
          error: "كود الاشتراك غير صحيح أو غير مفعل"
        }, 403);
      }

      const usedCount = Number(codeRecord.usedCount || 0);
      const maxProfiles = Number(codeRecord.maxProfiles || codeRecord.maxSubdomains || 1);

      if (usedCount >= maxProfiles) {
        return jsonResponse({
          ok: false,
          error: `هذا الكود مستهلك بالكامل (${usedCount}/${maxProfiles})`
        }, 403);
      }

      codeRecord.usedCount = usedCount + 1;
      codeRecord.createdUsernames = Array.isArray(codeRecord.createdUsernames)
        ? [...new Set([...codeRecord.createdUsernames, username])]
        : [username];
      await env.BIO_KV.put(codeKey, JSON.stringify(codeRecord));
      codeUsed = rawCode;
    } else {
      if (!existingProfile) {
        return jsonResponse({
          ok: false,
          error: "هذا البروفايل غير موجود للتعديل"
        }, 404);
      }
      if (existingProfile.pinHash !== pinHash) {
        return jsonResponse({
          ok: false,
          error: "كلمة مرور التعديل غير صحيحة"
        }, 401);
      }
    }

    const themeKey = THEMES[body.theme] ? body.theme : "gold";
    const bgUrl = isSafeUrl(body.bgUrl) ? String(body.bgUrl).trim() : "";
    const audioUrl = isSafeUrl(body.audioUrl) ? String(body.audioUrl).trim() : "";
    const avatarUrl = isSafeUrl(body.avatarUrl) ? String(body.avatarUrl).trim() : "";

    const words = Array.isArray(body.words)
      ? body.words.map((w) => String(w).trim()).filter(Boolean).slice(0, 20)
      : [];

    const links = Array.isArray(body.links)
      ? body.links
          .map((item) => ({
            label: String(item.label || "").trim().slice(0, 40),
            url: String(item.url || "").trim(),
            icon: String(item.icon || "fa-solid fa-link").trim().slice(0, 40)
          }))
          .filter((item) => item.label && isSafeUrl(item.url))
          .slice(0, 25)
      : [];

    const badges = Array.isArray(body.badges)
      ? body.badges
          .map((b) => ({
            title: String(b.title || "").trim().slice(0, 32),
            desc: String(b.desc || "").trim().slice(0, 140),
            color: /^#[0-9a-fA-F]{6}$/.test(String(b.color || ""))
              ? String(b.color)
              : "#d4af37",
            icon: String(b.icon || "fa-solid fa-certificate").trim().slice(0, 40)
          }))
          .filter((b) => b.title)
          .slice(0, 12)
      : [];

    const profileData = {
      username,
      pinHash,
      codeUsed,
      displayName: String(body.displayName || username).trim().slice(0, 40) || username,
      words: words.length ? words : [username],
      theme: themeKey,
      avatarUrl,
      bgUrl,
      audioUrl,
      discordId: String(body.discordId || "").replace(/\D/g, "").slice(0, 22),
      inviteCode: String(body.inviteCode || "").trim().replace(/^https?:\/\/discord\.gg\//i, "").slice(0, 32),
      links,
      badges,
      updatedAt: Date.now()
    };

    await env.BIO_KV.put(profileKey, JSON.stringify(profileData));

    return jsonResponse({
      ok: true,
      username,
      profileUrl: `https://${MAIN_DOMAIN}/u/${username}`
    });
  }

  return jsonResponse({ ok: false, error: "Unknown API route" }, 404);
}
function renderBuilderPage() {
  return `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>SFREM BIO | إنشاء وتخصيص بروفايل</title>
  <link href="https://fonts.googleapis.com/css2?family=Cairo:wght@500;600;700;800&family=JetBrains+Mono:wght@500;700&display=swap" rel="stylesheet" />
  <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.5.1/css/all.min.css" />
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: 'Cairo', sans-serif;
      background: radial-gradient(circle at 20% 10%, #1c170b 0%, #070709 60%);
      color: #f4f4f5;
      min-height: 100vh;
      padding: 24px 14px 50px;
    }
    .wrap { max-width: 760px; margin: 0 auto; display: flex; flex-direction: column; gap: 18px; }
    .top-bar {
      display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px;
      background: rgba(15, 15, 19, 0.85); border: 1px solid rgba(212, 175, 55, 0.28);
      border-radius: 20px; padding: 16px 20px;
    }
    .brand-title { font-size: 22px; font-weight: 800; color: #f3e5ab; }
    .brand-sub { font-size: 13px; color: #a1a1aa; }
    .buy-box { display: flex; flex-wrap: wrap; gap: 8px; }
    .buy-btn {
      display: inline-flex; align-items: center; gap: 7px; text-decoration: none;
      padding: 9px 14px; border-radius: 12px; font-size: 13px; font-weight: 700;
      background: rgba(212, 175, 55, 0.14); color: #f3e5ab; border: 1px solid rgba(212, 175, 55, 0.35);
      transition: 0.2s; cursor: pointer;
    }
    .buy-btn:hover { background: #d4af37; color: #09090b; }
    .card {
      background: rgba(14, 14, 18, 0.86); border: 1px solid rgba(255, 255, 255, 0.12);
      border-radius: 22px; padding: 20px; display: flex; flex-direction: column; gap: 14px;
    }
    .mode-switch { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
    .mode-btn {
      padding: 11px; border-radius: 12px; border: 1px solid rgba(255,255,255,0.14);
      background: rgba(255,255,255,0.04); color: #fff; font-family: inherit; font-weight: 700; cursor: pointer;
    }
    .mode-btn.active { background: linear-gradient(135deg, #b8860b, #d4af37); color: #09090b; border-color: #f3e5ab; }
    .grid-2 { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 12px; }
    label { display: block; font-size: 13px; color: #d4d4d8; margin-bottom: 5px; font-weight: 600; }
    input, select, textarea {
      width: 100%; padding: 10px 12px; border-radius: 12px;
      border: 1px solid rgba(255,255,255,0.15); background: rgba(9,9,12,0.85);
      color: #fff; font-family: 'Cairo', 'JetBrains Mono', monospace; font-size: 13px;
    }
    .url-preview { font-family: 'JetBrains Mono', monospace; font-size: 12px; color: #d4af37; margin-top: 5px; direction: ltr; text-align: left; }
    .dyn-list { display: flex; flex-direction: column; gap: 10px; }
    .dyn-row {
      display: grid; grid-template-columns: 1fr 1.4fr 1fr auto; gap: 8px; align-items: center;
      background: rgba(255,255,255,0.03); padding: 10px; border-radius: 14px; border: 1px solid rgba(255,255,255,0.08);
    }
    @media (max-width: 640px) { .dyn-row { grid-template-columns: 1fr; } }
    .add-btn {
      align-self: flex-start; padding: 8px 14px; border-radius: 11px;
      border: 1px dashed rgba(212, 175, 55, 0.5); background: rgba(212, 175, 55, 0.08);
      color: #f3e5ab; font-family: inherit; font-weight: 700; cursor: pointer;
    }
    .del-btn {
      padding: 9px 11px; border-radius: 10px; border: none;
      background: rgba(239, 68, 68, 0.2); color: #fca5a5; cursor: pointer;
    }
    .submit-btn {
      padding: 13px; border-radius: 14px; border: none;
      background: linear-gradient(135deg, #b8860b, #d4af37); color: #09090b;
      font-family: inherit; font-size: 15px; font-weight: 800; cursor: pointer;
    }
    .msg { padding: 12px 14px; border-radius: 12px; font-size: 13.5px; display: none; }
    .msg.ok { display: block; background: rgba(34, 197, 94, 0.15); border: 1px solid rgba(34, 197, 94, 0.4); color: #bbf7d0; }
    .msg.err { display: block; background: rgba(239, 68, 68, 0.15); border: 1px solid rgba(239, 68, 68, 0.4); color: #fecaca; }
    .rights-footer {
      text-align: center; padding-top: 8px; font-size: 13px; color: #a1a1aa;
    }
    .rights-footer a { color: #f3e5ab; text-decoration: none; font-weight: 700; }
    details.admin-box summary { cursor: pointer; font-weight: 700; color: #d4af37; }
    .admin-content { margin-top: 12px; display: flex; flex-direction: column; gap: 10px; }
    pre.admin-out {
      background: #050507; padding: 12px; border-radius: 12px; font-size: 11.5px;
      overflow-x: auto; color: #e4e4e7; border: 1px solid rgba(255,255,255,0.1);
    }
  </style>
</head>
<body>
  <div class="wrap">
    <div class="top-bar">
      <div>
        <div class="brand-title">SFREM BIO BUILDER</div>
        <div class="brand-sub">أنشئ صفحتك الخاصة على ${MAIN_DOMAIN}/u/username</div>
      </div>
      <div class="buy-box">
        <a class="buy-btn" href="${CONTACT_LINKS.discord}" target="_blank" rel="noopener"><i class="fa-brands fa-discord"></i> شراء عبر الديسكورد</a>
        <a class="buy-btn" href="${CONTACT_LINKS.telegram}" target="_blank" rel="noopener"><i class="fa-brands fa-telegram"></i> شراء عبر التيليجرام</a>
        <a class="buy-btn" href="https://wa.me/447450338193" target="_blank" rel="noopener"><i class="fa-brands fa-whatsapp"></i> واتساب</a>
      </div>
    </div>

    <form id="bioForm" class="card">
      <div class="mode-switch">
        <button type="button" id="modeCreate" class="mode-btn active" onclick="setMode('create')">إنشاء بروفايل جديد بكود</button>
        <button type="button" id="modeUpdate" class="mode-btn" onclick="setMode('update')">تعديل بروفايل حالي</button>
      </div>

      <div class="grid-2">
        <div>
          <label>اسم الرابط / اليوزر (بالإنكليزي)</label>
          <input id="username" type="text" placeholder="مثال: mhnd-profile" required oninput="updatePreview()" />
          <div class="url-preview" id="urlPreview">https://${MAIN_DOMAIN}/u/yourname</div>
        </div>
        <div id="codeFieldWrap">
          <label>كود الاشتراك (لمرة واحدة / حسب العدد)</label>
          <input id="code" type="text" placeholder="مثال: SFM-1234ABCD" />
        </div>
        <div>
          <label>كلمة مرور التعديل (للحفظ والتعديل لاحقاً)</label>
          <input id="editPin" type="password" placeholder="4 أحرف أو أرقام على الأقل" required />
        </div>
        <div>
          <label>الاسم المعروض</label>
          <input id="displayName" type="text" placeholder="الاسم الظاهر في الصفحة" />
        </div>
      </div>

      <div class="grid-2">
        <div>
          <label>لون الثيم</label>
          <select id="theme">
            <option value="gold">ذهبي ملكي</option>
            <option value="purple">بنفسجي نيون</option>
            <option value="cyan">سماوي</option>
            <option value="crimson">أحمر قاني</option>
            <option value="classic">أبيض كلاسيكي</option>
          </select>
        </div>
        <div>
          <label>Discord User ID (اختياري عبر Lanyard)</label>
          <input id="discordId" type="text" placeholder="مثال: 1574804788015796315" />
        </div>
        <div>
          <label>كود دعوة سيرفر ديسكورد (اختياري)</label>
          <input id="inviteCode" type="text" placeholder="مثال: hk7mgy2kqT" />
        </div>
        <div>
          <label>رابط صورة الأفاتار (اختياري)</label>
          <input id="avatarUrl" type="url" placeholder="https://..." />
        </div>
      </div>

      <div class="grid-2">
        <div>
          <label>رابط خلفية الفيديو (MP4) أو الصورة (GIF)</label>
          <input id="bgUrl" type="url" placeholder="https://.../bg.mp4" />
        </div>
        <div>
          <label>رابط الأغنية / الصوت (MP3)</label>
          <input id="audioUrl" type="url" placeholder="https://.../track.mp3" />
        </div>
      </div>

      <div>
        <label>الكلمات المتحركة (كل سطر كلمة أو عبارة)</label>
        <textarea id="words" rows="3" placeholder="Developer&#10;Creator&#10;2026"></textarea>
      </div>

      <div>
        <label>الروابط والتطبيقات (أي رابط أو تطبيق حتى لو غير معروف)</label>
        <div id="linksList" class="dyn-list"></div>
        <button type="button" class="add-btn" onclick="addLinkRow()">+ إضافة رابط أو تطبيق</button>
      </div>

      <div>
        <label>الشارات بجانب الحساب (اختيارية بالكامل)</label>
        <div id="badgesList" class="dyn-list"></div>
        <button type="button" class="add-btn" onclick="addBadgeRow()">+ إضافة شارة</button>
      </div>

      <div id="formMsg" class="msg"></div>
      <button type="submit" class="submit-btn" id="submitBtn">حفظ ونشر البروفايل</button>
    </form>

    <div class="card">
      <details class="admin-box">
        <summary>لوحة الإدارة (توليد أكواد اشتراك وإدارة الصفحات)</summary>
        <div class="admin-content">
          <div class="grid-2">
            <div>
              <label>رمز الإدارة (Admin Key)</label>
              <input id="adminKey" type="password" placeholder="أدخل رمز الإدارة" />
            </div>
            <div>
              <label>عدد البروفايلات المسموحة للكود</label>
              <input id="maxProfiles" type="number" value="1" min="1" max="50" />
            </div>
          </div>
          <div class="grid-2">
            <div>
              <label>كود مخصص (اختياري - يترك فارغ للتوليد التلقائي)</label>
              <input id="customCode" type="text" placeholder="مثال: VIP-5" />
            </div>
            <div style="display:flex; gap:8px; align-items:flex-end;">
              <button type="button" class="buy-btn" onclick="createCode()">توليد كود</button>
              <button type="button" class="buy-btn" onclick="loadOverview()">عرض الأكواد والصفحات</button>
            </div>
          </div>
          <pre id="adminOut" class="admin-out">النتائج تظهر هنا...</pre>
        </div>
      </details>
    </div>

    <div class="rights-footer">
      حقوق المنصة والنظام محفوظة لـ <a href="https://${MAIN_DOMAIN}" target="_blank" rel="noopener">${MAIN_DOMAIN}</a>
    </div>
  </div>

  <script>
    let currentMode = "create";

    function setMode(mode) {
      currentMode = mode;
      document.getElementById("modeCreate").classList.toggle("active", mode === "create");
      document.getElementById("modeUpdate").classList.toggle("active", mode === "update");
      document.getElementById("codeFieldWrap").style.display = mode === "create" ? "block" : "none";
      document.getElementById("submitBtn").textContent =
        mode === "create" ? "إنشاء ونشر البروفايل" : "حفظ التعديلات";
    }

    function updatePreview() {
      const slug = document.getElementById("username").value.toLowerCase().replace(/[^a-z0-9-]/g, "") || "yourname";
      document.getElementById("urlPreview").textContent = \`https://${MAIN_DOMAIN}/u/\${slug}\`;
    }

    function addLinkRow(label = "", url = "", icon = "fa-solid fa-link") {
      const row = document.createElement("div");
      row.className = "dyn-row";
      row.innerHTML = \`
        <input type="text" placeholder="اسم التطبيق أو الرابط" value="\${escapeAttr(label)}" class="l-label" />
        <input type="url" placeholder="https://..." value="\${escapeAttr(url)}" class="l-url" />
        <input type="text" placeholder="أيقونة FA مثل fa-solid fa-gamepad" value="\${escapeAttr(icon)}" class="l-icon" />
        <button type="button" class="del-btn" onclick="this.parentElement.remove()"><i class="fa-solid fa-trash"></i></button>
      \`;
      document.getElementById("linksList").appendChild(row);
    }

    function addBadgeRow(title = "", desc = "", color = "#d4af37", icon = "fa-solid fa-gem") {
      const row = document.createElement("div");
      row.className = "dyn-row";
      row.innerHTML = \`
        <input type="text" placeholder="اسم الشارة" value="\${escapeAttr(title)}" class="b-title" />
        <input type="text" placeholder="وصف الشارة عند الضغط" value="\${escapeAttr(desc)}" class="b-desc" />
        <input type="color" value="\${escapeAttr(color)}" class="b-color" style="height:38px; padding:3px;" />
        <button type="button" class="del-btn" onclick="this.parentElement.remove()"><i class="fa-solid fa-trash"></i></button>
      \`;
      document.getElementById("badgesList").appendChild(row);
    }

    function escapeAttr(s) {
      return String(s).replace(/"/g, "&quot;");
    }

    function showMsg(text, ok) {
      const el = document.getElementById("formMsg");
      el.className = "msg " + (ok ? "ok" : "err");
      el.innerHTML = text;
    }

    document.getElementById("bioForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      const links = Array.from(document.querySelectorAll("#linksList .dyn-row")).map((r) => ({
        label: r.querySelector(".l-label").value,
        url: r.querySelector(".l-url").value,
        icon: r.querySelector(".l-icon").value
      }));
      const badges = Array.from(document.querySelectorAll("#badgesList .dyn-row")).map((r) => ({
        title: r.querySelector(".b-title").value,
        desc: r.querySelector(".b-desc").value,
        color: r.querySelector(".b-color").value
      }));
      const words = document.getElementById("words").value.split(/\\r?\\n/).map((x) => x.trim()).filter(Boolean);

      const payload = {
        mode: currentMode,
        username: document.getElementById("username").value,
        code: document.getElementById("code").value,
        editPin: document.getElementById("editPin").value,
        displayName: document.getElementById("displayName").value,
        theme: document.getElementById("theme").value,
        discordId: document.getElementById("discordId").value,
        inviteCode: document.getElementById("inviteCode").value,
        avatarUrl: document.getElementById("avatarUrl").value,
        bgUrl: document.getElementById("bgUrl").value,
        audioUrl: document.getElementById("audioUrl").value,
        words,
        links,
        badges
      };

      const res = await fetch("/api/save-profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (!data.ok) {
        showMsg(data.error || "حدث خطأ", false);
        return;
      }
      showMsg(
        \`تم الحفظ بنجاح!<br>رابط البروفايل: <a href="\${data.profileUrl}" target="_blank" style="color:#fff;font-weight:700;">\${data.profileUrl}</a>\`,
        true
      );
    });

    async function createCode() {
      const res = await fetch("/api/admin/create-code", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          adminKey: document.getElementById("adminKey").value,
          maxProfiles: document.getElementById("maxProfiles").value,
          code: document.getElementById("customCode").value
        })
      });
      const data = await res.json();
      document.getElementById("adminOut").textContent = JSON.stringify(data, null, 2);
    }

    async function loadOverview() {
      const res = await fetch("/api/admin/overview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ adminKey: document.getElementById("adminKey").value })
      });
      const data = await res.json();
      document.getElementById("adminOut").textContent = JSON.stringify(data, null, 2);
    }

    addLinkRow();
  </script>
</body>
</html>`;
}
function renderProfilePage(profile) {
  const th = THEMES[profile.theme] || THEMES.gold;
  const safeName = escapeHtml(profile.displayName);
  const safeUsername = escapeHtml(profile.username);
  const safeAvatar = escapeHtml(profile.avatarUrl || "https://cdn.discordapp.com/embed/avatars/0.png");
  const safeBg = escapeHtml(profile.bgUrl || "");
  const safeAudio = escapeHtml(profile.audioUrl || "");
  const wordsJson = JSON.stringify(profile.words || [profile.displayName]);
  const badgesJson = JSON.stringify(profile.badges || []);
  const linksHtml = (profile.links || [])
    .map(
      (l) => `
      <a class="custom-link" href="${escapeHtml(l.url)}" target="_blank" rel="noopener noreferrer">
        <span class="link-left"><i class="${escapeHtml(l.icon || "fa-solid fa-link")}"></i><span>${escapeHtml(l.label)}</span></span>
        <i class="fa-solid fa-arrow-up-right-from-square" style="font-size:12px;opacity:.75;"></i>
      </a>`
    )
    .join("");

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${safeName} | ${MAIN_DOMAIN}/u/${safeUsername}</title>
  <link href="https://fonts.googleapis.com/css2?family=Cairo:wght@600;700;800&family=Plus+Jakarta+Sans:wght@400;600;700;800&family=JetBrains+Mono:wght@500;700&display=swap" rel="stylesheet" />
  <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.5.1/css/all.min.css" />
  <style>
    :root {
      --p: ${th.primary};
      --l: ${th.light};
      --g: ${th.glow};
      --b: ${th.border};
      --bgGrad: ${th.btnGrad};
      --btnTxt: ${th.btnText};
    }
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body {
      background: #060608; color: #fff; font-family: 'Plus Jakarta Sans', 'Cairo', sans-serif;
      min-height: 100vh; display: flex; justify-content: center; align-items: center;
      padding: 24px 12px; overflow-x: hidden; position: relative;
    }
    .bg-media { position: fixed; inset: 0; width: 100%; height: 100%; object-fit: cover; z-index: 0; filter: brightness(0.55) contrast(1.08); }
    .vignette { position: fixed; inset: 0; background: radial-gradient(circle at 50% 30%, rgba(0,0,0,0.25), rgba(0,0,0,0.88) 100%); z-index: 1; pointer-events: none; }
    #overlay {
      position: fixed; inset: 0; background: rgba(6,6,8,0.92); backdrop-filter: blur(18px);
      z-index: 500; display: flex; justify-content: center; align-items: center; cursor: pointer;
      transition: opacity 0.6s ease, visibility 0.6s ease;
    }
    #overlay.hidden { opacity: 0; visibility: hidden; pointer-events: none; }
    #overlay h2 { font-family: 'JetBrains Mono', monospace; letter-spacing: 5px; color: var(--l); text-shadow: 0 0 24px var(--g); }
    .card-wrap {
      position: relative; z-index: 5; width: 100%; max-width: 410px;
      display: flex; flex-direction: column; gap: 14px;
    }
    .glass {
      background: rgba(13, 13, 17, 0.68); backdrop-filter: blur(18px);
      border: 1px solid var(--b); border-radius: 22px; padding: 15px 16px;
      box-shadow: 0 14px 36px rgba(0,0,0,0.7);
    }
    .header { display: flex; align-items: center; gap: 15px; }
    .avatar { width: 82px; height: 82px; border-radius: 50%; object-fit: cover; border: 2px solid var(--p); box-shadow: 0 0 20px var(--g); flex-shrink: 0; }
    .name { font-size: 20px; font-weight: 800; color: #fff; }
    .tw { font-family: 'JetBrains Mono', 'Cairo', monospace; font-size: 13.5px; color: var(--l); min-height: 20px; margin-top: 4px; }
    .badges-row { display: flex; flex-wrap: wrap; gap: 7px; margin-top: 8px; }
    .badge-chip {
      border: 1px solid rgba(255,255,255,0.18); background: rgba(255,255,255,0.07);
      color: #fff; border-radius: 10px; padding: 4px 9px; font-size: 11.5px; font-weight: 700;
      cursor: pointer; display: inline-flex; align-items: center; gap: 5px;
    }
    .dc-row { display: flex; align-items: center; gap: 12px; }
    .dc-av { width: 48px; height: 48px; border-radius: 50%; object-fit: cover; border: 1px solid var(--b); }
    .dc-user { font-family: 'JetBrains Mono', monospace; font-weight: 700; font-size: 15px; }
    .dc-act { font-family: 'JetBrains Mono', monospace; font-size: 12px; color: rgba(255,255,255,0.75); margin-top: 2px; }
    .srv-row { display: flex; align-items: center; gap: 12px; }
    .srv-ic { width: 50px; height: 50px; border-radius: 14px; object-fit: cover; border: 1px solid var(--b); }
    .join-btn {
      display: inline-block; margin-top: 7px; padding: 4px 14px; border-radius: 9px;
      background: var(--bgGrad); color: var(--btnTxt); font-weight: 800; font-size: 12px; text-decoration: none;
    }
    .links-box { display: flex; flex-direction: column; gap: 9px; }
    .custom-link {
      display: flex; align-items: center; justify-content: space-between; text-decoration: none;
      color: #fff; background: rgba(15,15,20,0.72); border: 1px solid var(--b);
      border-radius: 16px; padding: 12px 15px; font-weight: 700; font-size: 13.5px; transition: 0.2s;
    }
    .custom-link:hover { transform: translateY(-2px); border-color: var(--p); }
    .link-left { display: flex; align-items: center; gap: 10px; color: var(--l); }
    .link-left span { color: #fff; }
    .footer {
      display: flex; align-items: center; justify-content: space-between; gap: 10px;
      font-size: 12px; color: rgba(255,255,255,0.78); padding: 10px 14px;
    }
    .footer a { color: var(--l); text-decoration: none; font-weight: 700; }
    .audio-btn {
      background: rgba(255,255,255,0.1); border: 1px solid var(--b); color: var(--l);
      width: 32px; height: 32px; border-radius: 50%; cursor: pointer;
    }
    .modal {
      position: fixed; inset: 0; background: rgba(0,0,0,0.75); z-index: 900;
      display: none; justify-content: center; align-items: center; padding: 16px;
    }
    .modal.open { display: flex; }
    .modal-box {
      max-width: 320px; width: 100%; background: #121216; border: 1px solid var(--p);
      border-radius: 18px; padding: 16px; display: flex; flex-direction: column; gap: 8px;
    }
  </style>
</head>
<body>
  <div id="overlay" onclick="enterPage()"><h2>CLICK TO ENTER</h2></div>

  ${
    safeBg
      ? safeBg.toLowerCase().includes(".mp4") || safeBg.toLowerCase().includes(".webm")
        ? `<video id="bgVideo" class="bg-media" src="${safeBg}" autoplay loop muted playsinline></video>`
        : `<img class="bg-media" src="${safeBg}" alt="Background" />`
      : `<div class="bg-media" style="background: radial-gradient(circle at 50% 25%, #231d0c, #060608 75%);"></div>`
  }
  <div class="vignette"></div>

  <div id="badgeModal" class="modal" onclick="this.classList.remove('open')">
    <div class="modal-box" onclick="event.stopPropagation()">
      <strong id="mTitle" style="color:var(--l);"></strong>
      <p id="mDesc" style="font-size:13px;color:#e4e4e7;"></p>
    </div>
  </div>

  <div class="card-wrap">
    <div class="glass header">
      <img id="mainAv" class="avatar" src="${safeAvatar}" alt="Avatar" />
      <div>
        <div id="mainName" class="name">${safeName}</div>
        <div id="tw" class="tw"></div>
        <div id="badgesWrap" class="badges-row"></div>
      </div>
    </div>

    ${
      profile.discordId
        ? `<div class="glass dc-row">
            <img id="dcAv" class="dc-av" src="${safeAvatar}" alt="Discord" />
            <div>
              <div id="dcUser" class="dc-user">${safeUsername}</div>
              <div id="dcAct" class="dc-act">Loading presence...</div>
            </div>
          </div>`
        : ""
    }

    ${
      profile.inviteCode
        ? `<div class="glass srv-row">
            <img id="srvIc" class="srv-ic" src="https://cdn.discordapp.com/embed/avatars/1.png" alt="Server" />
            <div>
              <div id="srvName" style="font-weight:700;">Discord Server</div>
              <div id="srvStats" style="font-size:12px;color:rgba(255,255,255,0.75);"></div>
              <a class="join-btn" href="https://discord.gg/${escapeHtml(profile.inviteCode)}" target="_blank" rel="noopener noreferrer">Join</a>
            </div>
          </div>`
        : ""
    }

    ${linksHtml ? `<div class="links-box">${linksHtml}</div>` : ""}

    <div class="glass footer">
      <a href="https://${MAIN_DOMAIN}" target="_blank" rel="noopener noreferrer">Powered by ${MAIN_DOMAIN}</a>
      ${
        safeAudio
          ? `<button type="button" class="audio-btn" onclick="toggleSound()"><i id="sndIcon" class="fa-solid fa-volume-high"></i></button>`
          : ""
      }
    </div>
  </div>

  ${safeAudio ? `<audio id="snd" src="${safeAudio}" loop preload="none"></audio>` : ""}

  <script>
    const DISCORD_ID = ${JSON.stringify(profile.discordId || "")};
    const INVITE_CODE = ${JSON.stringify(profile.inviteCode || "")};
    const WORDS = ${wordsJson};
    const BADGES = ${badgesJson};

    function enterPage() {
      document.getElementById("overlay").classList.add("hidden");
      const v = document.getElementById("bgVideo");
      if (v) v.play().catch(() => {});
      const a = document.getElementById("snd");
      if (a) { a.volume = 0.65; a.play().catch(() => {}); }
    }

    function toggleSound() {
      const a = document.getElementById("snd");
      const ic = document.getElementById("sndIcon");
      if (!a) return;
      if (a.paused) { a.play().catch(() => {}); ic.className = "fa-solid fa-volume-high"; }
      else { a.pause(); ic.className = "fa-solid fa-volume-xmark"; }
    }

    const bWrap = document.getElementById("badgesWrap");
    BADGES.forEach((b) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "badge-chip";
      btn.style.borderColor = b.color;
      btn.style.boxShadow = \`0 0 10px \${b.color}33\`;
      btn.textContent = b.title;
      btn.onclick = () => {
        document.getElementById("mTitle").textContent = b.title;
        document.getElementById("mDesc").textContent = b.desc || "Custom badge";
        document.getElementById("badgeModal").classList.add("open");
      };
      bWrap.appendChild(btn);
    });

    let wi = 0, ci = 0, del = false;
    const twEl = document.getElementById("tw");
    function loopTw() {
      const w = WORDS[wi] || "";
      twEl.textContent = del ? w.slice(0, ci - 1) : w.slice(0, ci + 1);
      ci += del ? -1 : 1;
      let sp = del ? 55 : 105;
      if (!del && ci === w.length) { sp = 1600; del = true; }
      else if (del && ci === 0) { del = false; wi = (wi + 1) % WORDS.length; sp = 350; }
      setTimeout(loopTw, sp);
    }
    loopTw();

    async function loadDiscord() {
      if (!DISCORD_ID) return;
      try {
        const r = await fetch(\`https://api.lanyard.rest/v1/users/\${DISCORD_ID}\`, { cache: "no-store" });
        const j = await r.json();
        if (!j.success || !j.data) return;
        const u = j.data.discord_user;
        if (u.avatar) {
          const ext = u.avatar.startsWith("a_") ? "gif" : "png";
          const url = \`https://cdn.discordapp.com/avatars/\${u.id}/\${u.avatar}.\${ext}?size=256\`;
          document.getElementById("mainAv").src = url;
          const dcAv = document.getElementById("dcAv");
          if (dcAv) dcAv.src = url;
        }
        const dcUser = document.getElementById("dcUser");
        if (dcUser) dcUser.textContent = u.username || u.global_name;
        const dcAct = document.getElementById("dcAct");
        if (dcAct) {
          const st = j.data.discord_status || "offline";
          const act = Array.isArray(j.data.activities) ? j.data.activities.find(x => x.state || x.name) : null;
          dcAct.textContent = st === "offline" ? "Offline" : (act ? (act.state || act.name) : st.toUpperCase());
        }
      } catch {}
    }

    async function loadServer() {
      if (!INVITE_CODE) return;
      try {
        const r = await fetch(\`https://discord.com/api/v9/invites/\${INVITE_CODE}?with_counts=true\`, { cache: "no-store" });
        const d = await r.json();
        if (!d.guild) return;
        document.getElementById("srvName").textContent = d.guild.name;
        document.getElementById("srvStats").textContent = \`\${d.approximate_presence_count || 0} Online • \${d.approximate_member_count || 0} Members\`;
        if (d.guild.icon) {
          const ext = d.guild.icon.startsWith("a_") ? "gif" : "png";
          document.getElementById("srvIc").src = \`https://cdn.discordapp.com/icons/\${d.guild.id}/\${d.guild.icon}.\${ext}?size=128\`;
        }
      } catch {}
    }

    loadDiscord();
    loadServer();
    setInterval(loadDiscord, 12000);
  </script>
</body>
</html>`;
}

export default {
  async fetch(request, env) {
    const route = parseRoute(request);

    if (route.type === "api") {
      return handleApi(request, env, route.pathname);
    }

    if (route.type === "profile") {
      const data = await env.BIO_KV.get(`profile:${route.username}`, { type: "json" });
      if (!data) {
        return htmlResponse(
          `<!DOCTYPE html><html lang="ar" dir="rtl"><body style="background:#070709;color:#fff;font-family:sans-serif;display:flex;flex-direction:column;gap:12px;align-items:center;justify-content:center;height:100vh;"><h2>البروفايل (${escapeHtml(route.username)}) غير موجود</h2><a href="https://${MAIN_DOMAIN}" style="color:#d4af37;">إنشاء بروفايل على ${MAIN_DOMAIN}</a></body></html>`,
          404
        );
      }
      return htmlResponse(renderProfilePage(data));
    }

    return htmlResponse(renderBuilderPage());
  }
};
