import {
  clearGoogleOAuthCookies,
  googleOAuthCallbackPath,
  googleOAuthConfigured,
  googleOAuthStartPath,
  handleGoogleOAuthStart,
  resolveGoogleOAuthCallback,
  type GoogleOAuthEnv,
  type GoogleOAuthProfile,
} from "./google-oauth";
import {
  beginTotpEnrollment,
  completeTotpEnrollment,
  removeTotp,
  totpState,
  verifyTotp,
  type TotpEnv,
  type TotpState,
} from "./totp";

const LOGIN_PATH = "/__login";
const LOGOUT_PATH = "/__logout";
const ACCOUNT_PATH = "/__account";
const SESSION_COOKIE = "__Host-am_prod_session";
const SESSION_TTL_SECONDS = 12 * 60 * 60; // password recovery only
const GOOGLE_SESSION_IDLE_SECONDS = 30 * 24 * 60 * 60;
const GOOGLE_SESSION_MAX_AGE_SECONDS = 90 * 24 * 60 * 60;
const GOOGLE_SESSION_RENEW_INTERVAL_SECONDS = 60 * 60;
// Cloudflare Workers production rejects PBKDF2 iteration counts above 100,000.
// Keep the deployed runtime ceiling pinned here and guarded by CI.
const PASSWORD_ITERATIONS = 100_000;
const MAX_FAILED_ATTEMPTS = 5;
const LOCK_SECONDS = 15 * 60;
const STEP_UP_TTL_SECONDS = 30 * 60;
const TOTP_STEP_UP_ERRORS = {
  "setup-required": { status: 403, code: "MFA_SETUP_REQUIRED", error: "Hãy bật Authenticator trong Tài khoản & bảo mật trước khi xác minh." },
  "unavailable": { status: 503, code: "MFA_UNAVAILABLE", error: "Dịch vụ xác minh Authenticator hiện không khả dụng. Vui lòng thử lại sau." },
  "invalid-code": { status: 401, code: "MFA_INVALID_CODE", error: "Mã Authenticator không đúng hoặc đã hết hạn." },
} as const;
const encoder = new TextEncoder();

type ProductionAuthEnv = GoogleOAuthEnv & TotpEnv & {
  DB: D1Database;
  CONTROL_OWNER_EMAILS?: string;
  APPLICATION_MANAGEMENT_INITIAL_ADMIN_PASSWORD?: string;
  APPLICATION_MANAGEMENT_PRODUCTION_READBACK_SECRET?: string;
};

export type ProductionIdentity = {
  email: string;
  displayName: string;
  mustChangePassword: boolean;
  sessionHash: string;
  authMethod: "google" | "password";
  stepUpAt: number | null;
};

function text(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

function normalizeEmail(value: unknown) {
  const email = text(value).toLowerCase();
  return /^[^\s@,]+@[^\s@,]+\.[^\s@,]+$/.test(email) ? email : "";
}

function ownerEmails(value: unknown) {
  return text(value)
    .split(",")
    .map((item) => normalizeEmail(item))
    .filter(Boolean);
}

function base64Url(bytes: Uint8Array) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/g, "");
}

function base64UrlBytes(value: string) {
  const normalized = value.replaceAll("-", "+").replaceAll("_", "/");
  const padded = normalized + "=".repeat((4 - (normalized.length % 4)) % 4);
  const binary = atob(padded);
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

async function sha256(value: string) {
  return base64Url(new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(value))));
}

async function secureEqual(left: string, right: string) {
  if (!left || !right) return false;
  const [a, b] = await Promise.all([
    crypto.subtle.digest("SHA-256", encoder.encode(left)),
    crypto.subtle.digest("SHA-256", encoder.encode(right)),
  ]);
  const leftBytes = new Uint8Array(a);
  const rightBytes = new Uint8Array(b);
  let difference = leftBytes.length ^ rightBytes.length;
  const length = Math.max(leftBytes.length, rightBytes.length);
  for (let index = 0; index < length; index += 1) {
    difference |= (leftBytes[index] ?? 0) ^ (rightBytes[index] ?? 0);
  }
  return difference === 0;
}

async function passwordHash(password: string, saltBytes: Uint8Array, iterations = PASSWORD_ITERATIONS) {
  const material = await crypto.subtle.importKey(
    "raw",
    encoder.encode(password),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: saltBytes as BufferSource, iterations },
    material,
    256,
  );
  return base64Url(new Uint8Array(bits));
}

async function newPasswordRecord(password: string) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return {
    salt: base64Url(salt),
    hash: await passwordHash(password, salt),
    iterations: PASSWORD_ITERATIONS,
  };
}

async function passwordMatches(password: string, salt: string, expected: string, iterations: number) {
  try {
    const candidate = await passwordHash(password, base64UrlBytes(salt), iterations);
    return secureEqual(candidate, expected);
  } catch {
    return false;
  }
}

function cookieValue(headers: Headers, name: string) {
  for (const entry of (headers.get("cookie") ?? "").split(";")) {
    const [rawName, ...rest] = entry.trim().split("=");
    if (rawName === name) return rest.join("=");
  }
  return "";
}

function secureHeaders(contentType = "text/html; charset=utf-8") {
  return {
    "cache-control": "no-store, private",
    "content-type": contentType,
    "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; script-src 'self'; img-src 'self' data:; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
    "referrer-policy": "no-referrer",
    "x-content-type-options": "nosniff",
    "x-frame-options": "DENY",
  };
}

function escapeHtml(value: unknown) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function sameOriginPost(request: Request, allowOpaqueLoginOrigin = false) {
  if (request.method !== "POST") return true;

  const targetOrigin = new URL(request.url).origin;
  const origin = request.headers.get("origin")?.trim() ?? "";
  if (origin && origin !== "null") return origin === targetOrigin;

  const referer = request.headers.get("referer")?.trim() ?? "";
  if (referer) {
    try {
      if (new URL(referer).origin === targetOrigin) return true;
    } catch {
      return false;
    }
  }

  const fetchSite = request.headers.get("sec-fetch-site")?.trim().toLowerCase() ?? "";
  if (fetchSite === "same-origin" || fetchSite === "none") return true;
  if (fetchSite === "cross-site") return false;

  // Some privacy modes and Cloudflare edges can surface a browser form POST
  // as Origin:null while stripping Referer/Sec-Fetch-Site. Permit that only
  // for the unauthenticated login endpoint. Authenticated mutations keep the
  // stricter same-origin requirement.
  if (allowOpaqueLoginOrigin && origin === "null" && !referer && !fetchSite) return true;

  // Non-browser clients may omit Origin/Referer/Sec-Fetch-Site entirely.
  return !origin && !referer && !fetchSite;
}

function shell(title: string, body: string) {
  return `<!doctype html>
<html lang="vi">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHtml(title)} · Application Management</title>
<style>
:root{color-scheme:dark;font-family:Inter,system-ui,sans-serif;background:#07120f;color:#effaf6}*{box-sizing:border-box}body{min-height:100vh;margin:0;display:grid;place-items:center;padding:20px;background:radial-gradient(circle at 20% 0,#123e32 0,transparent 36%),#07120f}.card{width:min(560px,100%);background:#0b211b;border:1px solid #1f5748;border-radius:18px;padding:26px;box-shadow:0 28px 80px #0009}h1{font-size:24px;margin:0 0 8px}h2{font-size:16px;margin:24px 0 8px}p{color:#a8c8bd;line-height:1.55}label{display:block;margin:14px 0 6px;font-size:13px;font-weight:700}input{width:100%;padding:12px 13px;border:1px solid #2c6857;border-radius:9px;background:#071812;color:#fff}button,.button{display:inline-flex;align-items:center;justify-content:center;min-height:42px;margin-top:14px;padding:0 16px;border:1px solid #37a480;border-radius:9px;background:#167258;color:#fff;font-weight:800;text-decoration:none;cursor:pointer}.secondary{background:#102f27;border-color:#2b6857}.row{display:flex;gap:9px;flex-wrap:wrap}.error{padding:10px 12px;border:1px solid #9e4242;border-radius:9px;background:#401d1d;color:#ffd5d5}.success{padding:10px 12px;border:1px solid #29815f;border-radius:9px;background:#123d30;color:#caffec}.note{font-size:12px;color:#779d90}.field{padding:10px 12px;border:1px solid #244f43;border-radius:9px;background:#0a1915}.field span,.field strong{display:block}.field span{font-size:11px;color:#7ea596}.field strong{margin-top:4px;overflow-wrap:anywhere}.google{width:100%;background:#fff;color:#1f1f1f;border-color:#d8dadd}.divider{display:flex;align-items:center;gap:10px;margin:18px 0;color:#688f82;font-size:12px}.divider:before,.divider:after{content:"";height:1px;background:#244f43;flex:1}.qr-shell{display:grid;place-items:center;margin:16px auto;padding:14px;width:max-content;max-width:100%;border-radius:16px;background:#fff;box-shadow:0 10px 28px #0005}.qr-shell canvas,.qr-shell img{display:block;max-width:100%;height:auto}.qr-target{width:232px;min-height:232px;display:grid;place-items:center;color:#34564d;font-size:12px;text-align:center}.mfa-steps{margin:10px 0;padding-left:20px;color:#c6ded6;line-height:1.6}.manual-key{margin-top:14px;border-top:1px solid #245244;padding-top:10px}details{margin-top:12px;padding-top:4px}summary{cursor:pointer;color:#9bc4b6;font-size:13px;font-weight:700}</style>
</head>
<body><main class="card">${body}</main></body>
</html>`;
}

function loginPage(message = "", email = "", googleEnabled = false) {
  const notice = message ? `<p class="error">${escapeHtml(message)}</p>` : "";
  const google = googleEnabled
    ? `<a class="button google" href="${googleOAuthStartPath()}">G&nbsp;&nbsp;Tiếp tục với Google</a>
       <div class="divider"><span>hoặc tài khoản khôi phục</span></div>`
    : "";
  return shell("Đăng nhập", `
    <h1>Application Management</h1>
    <p>Đăng nhập quản trị Production bằng Google. Mật khẩu nội bộ chỉ được giữ làm phương án khôi phục trong giai đoạn chuyển đổi.</p>
    ${notice}
    ${google}
    <details ${googleEnabled ? "" : "open"}>
      <summary>Đăng nhập bằng mật khẩu khôi phục</summary>
      <form method="post" action="${LOGIN_PATH}">
        <label for="email">Email quản trị</label>
        <input id="email" name="email" type="email" autocomplete="username" required value="${escapeHtml(email)}">
        <label for="password">Mật khẩu</label>
        <input id="password" name="password" type="password" autocomplete="current-password" required minlength="12">
        <button class="secondary" type="submit">Đăng nhập khôi phục</button>
      </form>
    </details>
    <p class="note">Google chỉ dùng để xác thực danh tính. Quyền Owner/Reviewer/Viewer vẫn do Application Management quyết định.</p>
  `);
}

function loginPageForEnv(env: ProductionAuthEnv, message = "", email = "") {
  return loginPage(message, email, googleOAuthConfigured(env));
}

type AccountPageData = {
  phone?: string | null;
  googleLinked?: boolean;
  googleEmail?: string | null;
  totp?: TotpState | null;
  setupSecret?: string | null;
  setupUri?: string | null;
};

function accountPage(identity: ProductionIdentity, profile: AccountPageData, notice = "") {
  const message = notice
    ? `<p class="${notice.startsWith("Lỗi:") || notice.startsWith("Cần ") ? "error" : "success"}">${escapeHtml(notice)}</p>`
    : "";
  return shell("Tài khoản & bảo mật", `
    <h1>Tài khoản & bảo mật</h1>
    <p>Quản lý trực tiếp tài khoản Production của Application Management.</p>
    ${message}
    ${identity.mustChangePassword && identity.authMethod !== "google"
      ? `<div class="field" role="status">
          <span>Đăng nhập ứng dụng</span>
          <p class="note">Bạn đang dùng phiên mật khẩu khởi tạo. Đăng nhập bằng
          Google đã được xác minh để mở các ứng dụng liên kết mà không cần đổi
          mật khẩu khôi phục ngay. Nếu không dùng Google, bạn vẫn có thể
          cập nhật mật khẩu khôi phục trong phần tùy chọn bên dưới.</p>
          <a class="button secondary" href="${googleOAuthStartPath()}">Tiếp tục bằng Google</a>
        </div>`
      : "" }
    <div class="field"><span>Email quyền nội bộ</span><strong>${escapeHtml(identity.email)}</strong></div>
    <div class="field"><span>Đăng nhập chính</span><strong>${profile.googleLinked ? `Google · ${escapeHtml(profile.googleEmail || identity.email)}` : "Tài khoản khôi phục"}</strong></div>
    <div class="field"><span>Duy trì đăng nhập</span><strong>${identity.authMethod === "google" ? "Bật · tự gia hạn khi sử dụng ứng dụng" : "Phiên khôi phục · 12 giờ"}</strong>
      <p class="note">Phiên Google mới: 30 ngày không hoạt động, tối đa 90 ngày kể từ lần đăng nhập. Phiên cũ cần đăng nhập lại một lần; xác minh thao tác nhạy cảm vẫn có hiệu lực 30 phút.</p>
    </div>
    <div class="field"><span>Bảo mật hai lớp (2FA)</span><strong>${profile.totp?.enabled ? "Đang bật · chỉ xác minh khi thao tác nhạy cảm" : "Đang tắt · có thể bật trong Cài đặt"}</strong></div>
    ${profile.setupSecret ? `
      <div class="success">
        <strong>Thiết lập Google Authenticator</strong>
        <ol class="mfa-steps">
          <li>Mở Google Authenticator trên điện thoại.</li>
          <li>Nhấn dấu <strong>+</strong> → <strong>Quét mã QR</strong>.</li>
          <li>Quét mã bên dưới, sau đó nhập mã 6 số để xác nhận.</li>
        </ol>
        <div class="qr-shell">
          <div class="qr-target" data-authenticator-qr="${escapeHtml(profile.setupUri ?? "")}" aria-label="Mã QR thiết lập Google Authenticator">Đang tạo mã QR…</div>
        </div>
        <p class="note">Mã QR được tạo cục bộ ngay trong App-Manager; khóa Authenticator không được gửi tới dịch vụ QR bên ngoài.</p>
        <details class="manual-key">
          <summary>Không quét được? Nhập khóa thiết lập thủ công</summary>
          <div class="field"><span>Khóa thiết lập</span><strong>${escapeHtml(profile.setupSecret)}</strong></div>
        </details>
      </div>
      <script defer src="/vendor/qrcode.min.js"></script>
      <script defer src="/authenticator-qr.js"></script>
    ` : ""}
    ${profile.setupSecret || profile.totp?.pending ? `
      <form method="post" action="${ACCOUNT_PATH}/mfa/verify">
        ${profile.setupSecret ? "" : `<h2>Hoàn tất thiết lập Google Authenticator</h2><p class="note">Nhập mã 6 số từ mục Application Management đã quét.</p>`}
        <label for="verifyTotpCode">Mã 6 số trong Google Authenticator</label>
        <input id="verifyTotpCode" name="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" required>
        <button type="submit">Xác nhận và bật Authenticator</button>
      </form>
    ` : ""}
    ${profile.totp?.configured && !profile.totp.enabled && !profile.setupSecret ? `
      <form method="post" action="${ACCOUNT_PATH}/mfa/setup">
        ${profile.totp.pending ? `<p class="note">Nếu không còn mục đã quét, tạo mã QR mới để thiết lập lại.</p><button class="secondary" type="submit">Tạo mã QR mới</button>`
          : `<h2>Xác thực tăng cường</h2><p class="note">Chỉ dùng khi thay đổi bảo mật hoặc thực hiện thao tác nhạy cảm.</p><button type="submit">Thiết lập Google Authenticator</button>`}
      </form>
    ` : ""}
    ${profile.totp?.enabled ? `
      <form method="post" action="${ACCOUNT_PATH}/mfa/step-up">
        <h2>Xác minh thao tác nhạy cảm</h2>
        <label for="stepUpTotpCode">Mã Authenticator</label>
        <input id="stepUpTotpCode" name="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" required>
        <button type="submit">Xác minh trong 30 phút</button>
        <p class="note">${identity.stepUpAt && Math.floor(Date.now()/1000) - identity.stepUpAt < STEP_UP_TTL_SECONDS ? "Phiên này vừa được xác minh tăng cường." : "Chưa có xác minh tăng cường gần đây."}</p>
      </form>
      <form method="post" action="${ACCOUNT_PATH}/mfa/disable">
        <button class="secondary" type="submit">Tắt Authenticator</button>
        <p class="note">Yêu cầu một lần xác minh tăng cường còn hiệu lực.</p>
      </form>
    ` : ""}
    <form method="post" action="${ACCOUNT_PATH}/profile">
      <h2>Thông tin tài khoản</h2>
      <label for="displayName">Tên hiển thị</label>
      <input id="displayName" name="displayName" maxlength="80" required value="${escapeHtml(identity.displayName)}">
      <label for="phone">Số điện thoại</label>
      <input id="phone" name="phone" maxlength="32" inputmode="tel" value="${escapeHtml(profile.phone ?? "")}">
      <button type="submit">Lưu thông tin</button>
    </form>
    <details>
      <summary>Tùy chọn khôi phục nâng cao · Đổi email / mật khẩu</summary>
    <form method="post" action="${ACCOUNT_PATH}/email">
      <h2>Đổi email quyền nội bộ</h2>
      <label for="newEmail">Email mới</label>
      <input id="newEmail" name="newEmail" type="email" autocomplete="email" required>
      <label for="emailPassword">Mật khẩu hiện tại</label>
      <input id="emailPassword" name="currentPassword" type="password" autocomplete="current-password" required>
      <button type="submit">Đổi email và đăng nhập lại</button>
      <p class="note">Quyền Owner được giữ trong D1 và sẽ được chuyển cùng tài khoản; các phiên hiện tại sẽ bị thu hồi.</p>
    </form>
    <form method="post" action="${ACCOUNT_PATH}/password">
      <h2>Đổi mật khẩu</h2>
      <label for="currentPassword">Mật khẩu hiện tại</label>
      <input id="currentPassword" name="currentPassword" type="password" autocomplete="current-password" required>
      <label for="newPassword">Mật khẩu mới</label>
      <input id="newPassword" name="newPassword" type="password" autocomplete="new-password" minlength="12" required>
      <label for="confirmPassword">Nhập lại mật khẩu mới</label>
      <input id="confirmPassword" name="confirmPassword" type="password" autocomplete="new-password" minlength="12" required>
      <button type="submit">Đổi mật khẩu khôi phục</button>
    </form>
    </details>
    <div class="row"><a class="button secondary" href="/">Về Application Management</a><form method="post" action="${LOGOUT_PATH}"><button class="secondary" type="submit">Đăng xuất</button></form></div>
  `);
}

function responseHtml(html: string, status = 200) {
  return new Response(html, { status, headers: secureHeaders() });
}

function redirect(path: string, cookie?: string | readonly string[]) {
  const headers = new Headers(secureHeaders("text/plain; charset=utf-8"));
  headers.set("location", path);
  const cookies = Array.isArray(cookie) ? cookie : cookie ? [cookie] : [];
  for (const item of cookies) headers.append("set-cookie", item);
  return new Response("Redirecting", { status: 303, headers });
}

async function createSession(env: ProductionAuthEnv, email: string, authMethod: "google" | "password") {
  const now = Math.floor(Date.now() / 1000);
  await env.DB.prepare("DELETE FROM control_sessions WHERE expires_at<=?1").bind(now).run();
  const token = base64Url(crypto.getRandomValues(new Uint8Array(32)));
  const sessionHash = await sha256(token);
  const ttl = authMethod === "google" ? GOOGLE_SESSION_IDLE_SECONDS : SESSION_TTL_SECONDS;
  const expiresAt = now + ttl;
  await env.DB.prepare(
    "INSERT INTO control_sessions (session_id_hash,email,expires_at,created_at,last_seen_at,auth_method,step_up_at) VALUES (?1,?2,?3,?4,?4,?5,NULL)",
  ).bind(sessionHash, email, expiresAt, now, authMethod).run();
  const sameSite = authMethod === "google" ? "Lax" : "Strict";
  return {
    token,
    sessionHash,
    cookie: `${SESSION_COOKIE}=${token}; Max-Age=${ttl}; Path=/; HttpOnly; Secure; SameSite=${sameSite}`,
  };
}

async function accountByEmail(env: ProductionAuthEnv, email: string) {
  return env.DB.prepare(
    "SELECT email,display_name,phone,role,password_salt,password_hash,password_iterations,must_change_password,failed_attempts,locked_until,status FROM control_accounts WHERE email=?1 LIMIT 1",
  ).bind(email).first<{
    email: string;
    display_name: string | null;
    phone: string | null;
    role: string;
    password_salt: string;
    password_hash: string;
    password_iterations: number;
    must_change_password: number;
    failed_attempts: number;
    locked_until: number | null;
    status: string;
  }>();
}

class ProductionAuthStageError extends Error {
  stage: string;
  cause: unknown;

  constructor(stage: string, cause: unknown) {
    super(cause instanceof Error ? cause.message : String(cause ?? "unknown runtime error"));
    this.name = "ProductionAuthStageError";
    this.stage = stage;
    this.cause = cause;
  }
}

async function bootstrapOwner(env: ProductionAuthEnv, email: string, password: string) {
  const owners = ownerEmails(env.CONTROL_OWNER_EMAILS);
  const bootstrapPassword = text(env.APPLICATION_MANAGEMENT_INITIAL_ADMIN_PASSWORD);
  if (!owners.length || email !== owners[0] || bootstrapPassword.length < 14) return null;

  let secretMatches = false;
  try {
    secretMatches = await secureEqual(password, bootstrapPassword);
  } catch (error) {
    throw new ProductionAuthStageError("bootstrap-secret-verify", error);
  }
  if (!secretMatches) return null;

  let record: Awaited<ReturnType<typeof newPasswordRecord>>;
  try {
    record = await newPasswordRecord(password);
  } catch (error) {
    throw new ProductionAuthStageError("bootstrap-password-hash", error);
  }

  const displayName = email.split("@")[0] || "Administrator";
  try {
    await env.DB.prepare(
      "INSERT OR IGNORE INTO control_accounts (email,display_name,phone,role,password_salt,password_hash,password_iterations,must_change_password,failed_attempts,locked_until,status,created_at,updated_at) VALUES (?1,?2,NULL,'owner',?3,?4,?5,1,0,NULL,'active',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)",
    ).bind(email, displayName, record.salt, record.hash, record.iterations).run();
  } catch (error) {
    throw new ProductionAuthStageError("bootstrap-account-insert", error);
  }

  try {
    return await accountByEmail(env, email);
  } catch (error) {
    throw new ProductionAuthStageError("bootstrap-account-readback", error);
  }
}

async function markFailedLogin(env: ProductionAuthEnv, email: string, failedAttempts: number) {
  const next = failedAttempts + 1;
  const lockedUntil = next >= MAX_FAILED_ATTEMPTS ? Math.floor(Date.now() / 1000) + LOCK_SECONDS : null;
  await env.DB.prepare(
    "UPDATE control_accounts SET failed_attempts=?2,locked_until=?3,updated_at=CURRENT_TIMESTAMP WHERE email=?1",
  ).bind(email, next, lockedUntil).run();
}

async function linkedGoogleAccountEmail(env: ProductionAuthEnv, subject: string) {
  const row = await env.DB.prepare(
    "SELECT account_email FROM control_auth_identities WHERE provider='google' AND provider_subject=?1 LIMIT 1",
  ).bind(subject).first<{ account_email: string }>();
  return normalizeEmail(row?.account_email);
}

async function ensureGoogleAccount(env: ProductionAuthEnv, profile: GoogleOAuthProfile) {
  const linkedEmail = await linkedGoogleAccountEmail(env, profile.subject);
  if (linkedEmail) {
    const linked = await accountByEmail(env, linkedEmail);
    if (!linked || linked.status !== "active") return null;
    await env.DB.prepare(
      "UPDATE control_auth_identities SET provider_email=?2,email_verified=1,updated_at=CURRENT_TIMESTAMP WHERE provider='google' AND provider_subject=?1",
    ).bind(profile.subject, profile.email).run();
    return linked;
  }

  const configuredOwner = ownerEmails(env.CONTROL_OWNER_EMAILS).includes(profile.email);
  if (!configuredOwner) return null;

  let account = await accountByEmail(env, profile.email);
  if (!account) {
    const bootstrapRecovery = text(env.APPLICATION_MANAGEMENT_INITIAL_ADMIN_PASSWORD);
    const recoverySecret = bootstrapRecovery.length >= 14
      ? bootstrapRecovery
      : base64Url(crypto.getRandomValues(new Uint8Array(48)));
    const mustChangePassword = bootstrapRecovery.length >= 14 ? 1 : 0;
    const record = await newPasswordRecord(recoverySecret);
    await env.DB.prepare(
      "INSERT OR IGNORE INTO control_accounts (email,display_name,phone,role,password_salt,password_hash,password_iterations,must_change_password,failed_attempts,locked_until,status,created_at,updated_at) VALUES (?1,?2,NULL,'owner',?3,?4,?5,?6,0,NULL,'active',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)",
    ).bind(profile.email, profile.displayName, record.salt, record.hash, record.iterations, mustChangePassword).run();
    account = await accountByEmail(env, profile.email);
  }

  if (!account || account.status !== "active" || account.role !== "owner") return null;

  await env.DB.prepare(
    "INSERT INTO control_auth_identities (provider,provider_subject,account_email,provider_email,email_verified,created_at,updated_at) VALUES ('google',?1,?2,?3,1,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP) ON CONFLICT(provider,provider_subject) DO UPDATE SET provider_email=excluded.provider_email,email_verified=1,updated_at=CURRENT_TIMESTAMP",
  ).bind(profile.subject, account.email, profile.email).run();
  return account;
}

export function productionGoogleStartPath() {
  return googleOAuthStartPath();
}

export function productionGoogleCallbackPath() {
  return googleOAuthCallbackPath();
}

export function productionGoogleAuthConfigured(env: ProductionAuthEnv) {
  return googleOAuthConfigured(env);
}

export function handleProductionGoogleStart(request: Request, env: ProductionAuthEnv) {
  return handleGoogleOAuthStart(request, env);
}

export async function handleProductionGoogleCallback(request: Request, env: ProductionAuthEnv) {
  const clearCookies = clearGoogleOAuthCookies();
  let profile: GoogleOAuthProfile;
  try {
    profile = await resolveGoogleOAuthCallback(request, env);
  } catch (error) {
    const message = error instanceof Error ? error.message : "google_oauth_failed";
    console.error(`[production-auth:google-callback] ${message}`);
    const response = responseHtml(loginPageForEnv(env, "Không thể xác thực tài khoản Google. Hãy thử lại hoặc dùng phương án khôi phục."), 401);
    const headers = new Headers(response.headers);
    for (const cookie of clearCookies) headers.append("set-cookie", cookie);
    return new Response(response.body, { status: response.status, headers });
  }

  let account: Awaited<ReturnType<typeof accountByEmail>> = null;
  try {
    account = await ensureGoogleAccount(env, profile);
  } catch (error) {
    return productionAuthFailure("google-account-link", error);
  }

  if (!account) {
    const response = responseHtml(
      loginPageForEnv(env, "Tài khoản Google này chưa được cấp quyền quản trị Application Management.", profile.email),
      403,
    );
    const headers = new Headers(response.headers);
    for (const cookie of clearCookies) headers.append("set-cookie", cookie);
    return new Response(response.body, { status: response.status, headers });
  }

  let session: Awaited<ReturnType<typeof createSession>>;
  try {
    session = await createSession(env, account.email, "google");
  } catch (error) {
    return productionAuthFailure("google-session-create", error);
  }

  await env.DB.prepare(
    "UPDATE control_accounts SET display_name=?2,failed_attempts=0,locked_until=NULL,updated_at=CURRENT_TIMESTAMP WHERE email=?1",
  ).bind(account.email, profile.displayName).run();

  return redirect("/", [session.cookie, ...clearCookies]);
}

function productionAuthFailure(stage: string, error: unknown) {
  const detail = error instanceof Error
    ? `${error.name}: ${error.message}`
    : typeof error === "string"
      ? error
      : "unknown runtime error";
  console.error(`[production-auth:${stage}] ${detail}`);
  const headers = new Headers(secureHeaders());
  headers.set("x-application-management-auth-stage", stage);
  return new Response(
    shell("Đăng nhập tạm gián đoạn", `
      <h1>Đăng nhập tạm gián đoạn</h1>
      <p>Application Management gặp lỗi nội bộ khi xử lý đăng nhập. Không có mật khẩu hoặc secret nào được hiển thị.</p>
      <p class="note">Mã chẩn đoán: ${escapeHtml(stage)}</p>
      <a class="button secondary" href="${LOGIN_PATH}">Thử lại đăng nhập</a>
    `),
    { status: 500, headers },
  );
}

export async function productionIdentity(request: Request, env: ProductionAuthEnv): Promise<ProductionIdentity | null> {
  const token = cookieValue(request.headers, SESSION_COOKIE);
  if (!token) return null;
  const sessionHash = await sha256(token);
  const now = Math.floor(Date.now() / 1000);
  const row = await env.DB.prepare(
    "SELECT s.email,s.expires_at,s.created_at,s.last_seen_at,s.auth_method,s.step_up_at,a.display_name,a.must_change_password,a.status FROM control_sessions s JOIN control_accounts a ON a.email=s.email WHERE s.session_id_hash=?1 LIMIT 1",
  ).bind(sessionHash).first<{
    email: string;
    expires_at: number;
    created_at: number;
    last_seen_at: number;
    auth_method: string;
    step_up_at: number | null;
    display_name: string | null;
    must_change_password: number;
    status: string;
  }>();
  if (!row || row.status !== "active" || row.expires_at <= now
      || (row.auth_method === "google" && row.created_at + GOOGLE_SESSION_MAX_AGE_SECONDS <= now)) {
    if (row) await env.DB.prepare("DELETE FROM control_sessions WHERE session_id_hash=?1").bind(sessionHash).run();
    return null;
  }
  if (now - row.last_seen_at >= 300) {
    await env.DB.prepare("UPDATE control_sessions SET last_seen_at=?2 WHERE session_id_hash=?1").bind(sessionHash, now).run();
  }
  return {
    email: row.email,
    displayName: row.display_name?.trim() || row.email.split("@")[0] || "Administrator",
    mustChangePassword: row.must_change_password === 1,
    sessionHash,
    authMethod: row.auth_method === "google" ? "google" : "password",
    stepUpAt: row.step_up_at,
  };
}

export async function handleProductionLogin(request: Request, env: ProductionAuthEnv) {
  if (request.method === "GET") {
    const changed = new URL(request.url).searchParams.get("changed");
    return responseHtml(loginPageForEnv(env, changed === "email" ? "Email đăng nhập đã đổi. Hãy đăng nhập lại bằng email mới." : ""));
  }
  if (request.method !== "POST") return new Response("Method Not Allowed", { status: 405, headers: secureHeaders("text/plain; charset=utf-8") });
  if (!sameOriginPost(request, true)) return new Response("Forbidden", { status: 403, headers: secureHeaders("text/plain; charset=utf-8") });

  let form: FormData;
  try {
    form = await request.formData();
  } catch (error) {
    return productionAuthFailure("form-parse", error);
  }

  const email = normalizeEmail(form.get("email"));
  const password = text(form.get("password"));
  if (!email || password.length < 12 || password.length > 256) return responseHtml(loginPageForEnv(env, "Email hoặc mật khẩu không hợp lệ.", email), 400);

  let account: Awaited<ReturnType<typeof accountByEmail>> = null;
  try {
    account = await accountByEmail(env, email);
  } catch (error) {
    return productionAuthFailure("account-lookup", error);
  }

  if (!account) {
    try {
      account = await bootstrapOwner(env, email, password);
    } catch (error) {
      if (error instanceof ProductionAuthStageError) {
        return productionAuthFailure(error.stage, error.cause);
      }
      return productionAuthFailure("owner-bootstrap", error);
    }
  }
  if (!account || account.status !== "active") return responseHtml(loginPageForEnv(env, "Email hoặc mật khẩu không đúng.", email), 401);

  const now = Math.floor(Date.now() / 1000);
  if (account.locked_until && account.locked_until > now) {
    return responseHtml(loginPageForEnv(env, "Tài khoản đang tạm khóa do đăng nhập sai nhiều lần. Hãy thử lại sau.", email), 429);
  }

  let ok = false;
  try {
    ok = await passwordMatches(password, account.password_salt, account.password_hash, account.password_iterations);
  } catch (error) {
    return productionAuthFailure("password-verify", error);
  }
  if (!ok) {
    try {
      await markFailedLogin(env, email, account.failed_attempts);
    } catch (error) {
      return productionAuthFailure("failed-login-record", error);
    }
    return responseHtml(loginPageForEnv(env, "Email hoặc mật khẩu không đúng.", email), 401);
  }

  try {
    await env.DB.prepare(
      "UPDATE control_accounts SET failed_attempts=0,locked_until=NULL,updated_at=CURRENT_TIMESTAMP WHERE email=?1",
    ).bind(email).run();
  } catch (error) {
    return productionAuthFailure("login-reset", error);
  }

  let session: Awaited<ReturnType<typeof createSession>>;
  try {
    session = await createSession(env, email, "password");
  } catch (error) {
    return productionAuthFailure("session-create", error);
  }
  return redirect(account.must_change_password === 1 ? ACCOUNT_PATH : "/", session.cookie);
}

export async function handleProductionLogout(request: Request, env: ProductionAuthEnv) {
  if (request.method !== "POST" || !sameOriginPost(request)) return new Response("Method Not Allowed", { status: 405, headers: secureHeaders("text/plain; charset=utf-8") });
  const token = cookieValue(request.headers, SESSION_COOKIE);
  if (token) {
    const hash = await sha256(token);
    await env.DB.prepare("DELETE FROM control_sessions WHERE session_id_hash=?1").bind(hash).run();
  }
  return redirect(LOGIN_PATH, `${SESSION_COOKIE}=; Max-Age=0; Path=/; HttpOnly; Secure; SameSite=Strict`);
}

function stepUpFresh(identity: ProductionIdentity) {
  if (!identity.stepUpAt) return false;
  return Math.floor(Date.now() / 1000) - identity.stepUpAt <= STEP_UP_TTL_SECONDS;
}

async function accountPageData(env: ProductionAuthEnv, identity: ProductionIdentity): Promise<AccountPageData> {
  const [profile, google, mfa] = await Promise.all([
    env.DB.prepare("SELECT phone FROM control_accounts WHERE email=?1").bind(identity.email).first<{ phone: string | null }>(),
    env.DB.prepare("SELECT provider_email FROM control_auth_identities WHERE provider='google' AND account_email=?1 LIMIT 1").bind(identity.email).first<{ provider_email: string }>(),
    totpState(env, identity.email),
  ]);
  return {
    phone: profile?.phone ?? null,
    googleLinked: Boolean(google?.provider_email),
    googleEmail: google?.provider_email ?? null,
    totp: mfa,
  };
}

async function requireAccountStepUp(env: ProductionAuthEnv, identity: ProductionIdentity) {
  const state = await totpState(env, identity.email);
  return !state.enabled || stepUpFresh(identity);
}

// Only a previously authenticated, same-origin explicit activity request can renew.
// No refresh token, new session row, role change, or step-up extension.
async function renewProductionGoogleSession(request: Request, env: ProductionAuthEnv, identity: ProductionIdentity) {
  const headers = new Headers(secureHeaders("application/json; charset=utf-8"));
  if (request.headers.get("origin") !== new URL(request.url).origin
      || request.headers.get("sec-fetch-site") === "cross-site"
      || request.headers.get("x-am-session-activity") !== "1") {
    return Response.json({ ok: false }, { status: 403, headers });
  }
  if (identity.authMethod !== "google") return new Response(null, { status: 204, headers });
  const token = cookieValue(request.headers, SESSION_COOKIE);
  if (!token || await sha256(token) !== identity.sessionHash) return Response.json({ ok: false }, { status: 401, headers });

  const now = Math.floor(Date.now() / 1000);
  // Only new 30-day sessions qualify. Legacy 12-hour and short-lived contract
  // probe sessions must never be silently promoted. A single conditional
  // UPDATE keeps expiry, account status and revocation checks at the write.
  const row = await env.DB.prepare(
    "UPDATE control_sessions SET expires_at=MIN(created_at+?3,?2+?4) WHERE session_id_hash=?1 AND auth_method='google' AND expires_at>?2 AND created_at<=?2 AND created_at+?3>?2 AND expires_at-created_at>=?4 AND MIN(created_at+?3,?2+?4)-expires_at>=?5 AND EXISTS (SELECT 1 FROM control_accounts a WHERE a.email=control_sessions.email AND a.status='active') RETURNING expires_at",
  ).bind(identity.sessionHash, now, GOOGLE_SESSION_MAX_AGE_SECONDS, GOOGLE_SESSION_IDLE_SECONDS, GOOGLE_SESSION_RENEW_INTERVAL_SECONDS).first<{ expires_at: number }>();
  // A prior response may have been lost after the database write. Reissue
  // the existing bounded cookie without extending expiry or writing again.
  const current = row ?? await env.DB.prepare(
    "SELECT s.expires_at FROM control_sessions s JOIN control_accounts a ON a.email=s.email WHERE s.session_id_hash=?1 AND s.auth_method='google' AND s.expires_at>?2 AND s.created_at<=?2 AND s.created_at+?3>?2 AND s.expires_at-s.created_at>=?4 AND s.expires_at<=s.created_at+?3 AND a.status='active'",
  ).bind(identity.sessionHash, now, GOOGLE_SESSION_MAX_AGE_SECONDS, GOOGLE_SESSION_IDLE_SECONDS).first<{ expires_at: number }>();
  if (current) {
    headers.set("set-cookie", `${SESSION_COOKIE}=${token}; Max-Age=${current.expires_at - now}; Path=/; HttpOnly; Secure; SameSite=Lax`);
  }
  return new Response(null, { status: 204, headers });
}

export async function handleProductionAccount(request: Request, env: ProductionAuthEnv, identity: ProductionIdentity) {
  const url = new URL(request.url);
  if (request.method === "GET" && url.pathname === ACCOUNT_PATH) {
    // Plain settings page: no mandatory password or TOTP warning on entry.
    return responseHtml(accountPage(identity, await accountPageData(env, identity)));
  }
  if (request.method !== "POST" || !sameOriginPost(request)) return new Response("Method Not Allowed", { status: 405, headers: secureHeaders("text/plain; charset=utf-8") });

  if (url.pathname === `${ACCOUNT_PATH}/session-renew`) {
    return renewProductionGoogleSession(request, env, identity);
  }

  const form = await request.formData();

  if (url.pathname === `${ACCOUNT_PATH}/mfa/setup`) {
    try {
      const setup = await beginTotpEnrollment(env, identity.email, identity.displayName);
      const data = await accountPageData(env, identity);
      return responseHtml(accountPage(identity, { ...data, setupSecret: setup.secret, setupUri: setup.uri }, "Nhập mã 6 số để hoàn tất liên kết Authenticator."));
    } catch {
      return responseHtml(accountPage(identity, await accountPageData(env, identity), "Lỗi: Không thể bắt đầu thiết lập Authenticator."), 400);
    }
  }

  if (url.pathname === `${ACCOUNT_PATH}/mfa/verify`) {
    const ok = await completeTotpEnrollment(env, identity.email, form.get("code"));
    if (!ok) {
      const data = await accountPageData(env, identity);
      if (data.totp?.pending) return responseHtml(accountPage(identity, data, "Lỗi: Mã Authenticator không đúng hoặc đã hết hạn. Nhập mã mới để thử lại."), 401);
      return responseHtml(accountPage(identity, data, "Lỗi: Phiên thiết lập Authenticator không còn khả dụng. Hãy kiểm tra trạng thái 2FA."), 409);
    }
    const now = Math.floor(Date.now() / 1000);
    await env.DB.prepare("UPDATE control_sessions SET step_up_at=?2 WHERE session_id_hash=?1").bind(identity.sessionHash, now).run();
    return responseHtml(accountPage({ ...identity, stepUpAt: now }, await accountPageData(env, identity), "Đã bật Authenticator. Xác minh tăng cường có hiệu lực 30 phút."));
  }

  if (url.pathname === `${ACCOUNT_PATH}/mfa/step-up`) {
    const json = request.headers.get("accept")?.includes("application/json");
    const result = await verifyTotp(env, identity.email, form.get("code"));
    if (result !== "verified") {
      const { status, code, error } = TOTP_STEP_UP_ERRORS[result];
      if (json) return Response.json({ ok: false, code, error }, { status, headers: secureHeaders("application/json; charset=utf-8") });
      return responseHtml(accountPage(identity, await accountPageData(env, identity), "Lỗi: " + error), status);
    }
    const now = Math.floor(Date.now() / 1000);
    await env.DB.prepare("UPDATE control_sessions SET step_up_at=?2 WHERE session_id_hash=?1").bind(identity.sessionHash, now).run();
    if (json) return Response.json({ ok: true }, { headers: secureHeaders("application/json; charset=utf-8") });
    return responseHtml(accountPage({ ...identity, stepUpAt: now }, await accountPageData(env, identity), "Đã xác minh tăng cường. Thao tác nhạy cảm được mở trong 30 phút."));
  }

  if (url.pathname === `${ACCOUNT_PATH}/mfa/disable`) {
    if (!(await requireAccountStepUp(env, identity))) {
      return responseHtml(accountPage(identity, await accountPageData(env, identity), "Lỗi: Hãy xác minh Authenticator trước khi tắt lớp bảo mật này."), 403);
    }
    await removeTotp(env, identity.email);
    await env.DB.prepare("UPDATE control_sessions SET step_up_at=NULL WHERE email=?1").bind(identity.email).run();
    return responseHtml(accountPage({ ...identity, stepUpAt: null }, await accountPageData(env, identity), "Đã tắt Authenticator."));
  }

  if (url.pathname === `${ACCOUNT_PATH}/profile`) {
    const displayName = text(form.get("displayName")).slice(0, 80);
    const phone = text(form.get("phone")).slice(0, 32);
    if (!displayName) return responseHtml(accountPage(identity, { ...(await accountPageData(env, identity)), phone }, "Lỗi: Tên hiển thị không được để trống."), 400);
    if (phone && !/^[+0-9().\-\s]{6,32}$/.test(phone)) return responseHtml(accountPage(identity, { ...(await accountPageData(env, identity)), phone }, "Lỗi: Số điện thoại không hợp lệ."), 400);
    await env.DB.prepare(
      "UPDATE control_accounts SET display_name=?2,phone=?3,updated_at=CURRENT_TIMESTAMP WHERE email=?1",
    ).bind(identity.email, displayName, phone || null).run();
    return responseHtml(accountPage({ ...identity, displayName }, { ...(await accountPageData(env, identity)), phone }, "Đã lưu thông tin tài khoản."));
  }

  if (url.pathname === `${ACCOUNT_PATH}/email`) {
    if (!(await requireAccountStepUp(env, identity))) {
      return responseHtml(accountPage(identity, await accountPageData(env, identity), "Lỗi: Hãy xác minh Authenticator trước khi đổi email quyền nội bộ."), 403);
    }
    const newEmail = normalizeEmail(form.get("newEmail"));
    const currentPassword = text(form.get("currentPassword"));
    const accountData = await accountPageData(env, identity);
    if (!newEmail) return responseHtml(accountPage(identity, accountData, "Lỗi: Email mới không hợp lệ."), 400);
    if (newEmail === identity.email) return responseHtml(accountPage(identity, accountData, "Lỗi: Email mới đang trùng email hiện tại."), 400);
    const account = await accountByEmail(env, identity.email);
    if (!account || !(await passwordMatches(currentPassword, account.password_salt, account.password_hash, account.password_iterations))) {
      return responseHtml(accountPage(identity, accountData, "Lỗi: Mật khẩu hiện tại không đúng."), 401);
    }
    const existing = await accountByEmail(env, newEmail);
    if (existing) return responseHtml(accountPage(identity, accountData, "Lỗi: Email mới đã được sử dụng."), 409);
    const memberConflict = await env.DB.prepare("SELECT email FROM control_members WHERE email=?1 LIMIT 1").bind(newEmail).first<{ email: string }>();
    if (memberConflict) return responseHtml(accountPage(identity, accountData, "Lỗi: Email mới đã tồn tại trong danh sách quản trị."), 409);

    await env.DB.batch([
      env.DB.prepare("UPDATE control_devices SET email=?2 WHERE email=?1").bind(identity.email, newEmail),
      env.DB.prepare("UPDATE control_members SET email=?2,updated_at=CURRENT_TIMESTAMP WHERE email=?1").bind(identity.email, newEmail),
      env.DB.prepare("UPDATE control_accounts SET email=?2,updated_at=CURRENT_TIMESTAMP WHERE email=?1").bind(identity.email, newEmail),
      env.DB.prepare("DELETE FROM control_sessions WHERE email=?1").bind(newEmail),
    ]);
    return redirect(`${LOGIN_PATH}?changed=email`, `${SESSION_COOKIE}=; Max-Age=0; Path=/; HttpOnly; Secure; SameSite=Strict`);
  }

  if (url.pathname === `${ACCOUNT_PATH}/password`) {
    if (!(await requireAccountStepUp(env, identity))) {
      return responseHtml(accountPage(identity, await accountPageData(env, identity), "Lỗi: Hãy xác minh Authenticator trước khi đổi mật khẩu khôi phục."), 403);
    }
    const currentPassword = text(form.get("currentPassword"));
    const newPassword = text(form.get("newPassword"));
    const confirmPassword = text(form.get("confirmPassword"));
    const accountData = await accountPageData(env, identity);
    if (newPassword.length < 12 || newPassword.length > 256) return responseHtml(accountPage(identity, accountData, "Lỗi: Mật khẩu mới phải từ 12 đến 256 ký tự."), 400);
    if (newPassword !== confirmPassword) return responseHtml(accountPage(identity, accountData, "Lỗi: Hai lần nhập mật khẩu mới không khớp."), 400);
    const account = await accountByEmail(env, identity.email);
    if (!account || !(await passwordMatches(currentPassword, account.password_salt, account.password_hash, account.password_iterations))) {
      return responseHtml(accountPage(identity, accountData, "Lỗi: Mật khẩu hiện tại không đúng."), 401);
    }
    const record = await newPasswordRecord(newPassword);
    await env.DB.prepare(
      "UPDATE control_accounts SET password_salt=?2,password_hash=?3,password_iterations=?4,must_change_password=0,failed_attempts=0,locked_until=NULL,updated_at=CURRENT_TIMESTAMP WHERE email=?1",
    ).bind(identity.email, record.salt, record.hash, record.iterations).run();
    await env.DB.prepare("DELETE FROM control_sessions WHERE email=?1 AND session_id_hash<>?2").bind(identity.email, identity.sessionHash).run();
    return responseHtml(accountPage({ ...identity, mustChangePassword: false }, await accountPageData(env, identity), "Đã đổi mật khẩu. Các phiên đăng nhập khác đã bị thu hồi."));
  }

  return new Response("Not Found", { status: 404, headers: secureHeaders("text/plain; charset=utf-8") });
}

function sensitiveProductionMutation(pathname: string, payload: Record<string, unknown>) {
  const action = text(payload.action);
  const operation = text(payload.operation);

  if (pathname === "/api/center" && action === "manage-control-device") return true;
  if (pathname === "/api/focused-device-operation") return true;
  if (pathname === "/api/operations-auto-approval") return true;

  if (pathname === "/api/operations") {
    if (action === "set-auto-approval" || action === "set-auto-block-pending") return true;
    if (action === "manage-client-device") return true;
  }

  if (pathname === "/api/managed-apps") {
    if (action === "upsert" || action === "remove") return true;
  }

  if (pathname === "/api/deploy-ops") {
    return new Set([
      "save-target",
      "save-provider-credential",
      "remove-provider-credential",
      "safe-publish",
    ]).has(action);
  }

  if (pathname === "/api/apps/boi-ech/access" && action === "manage-access") return true;
  if (pathname === "/api/apps/boi-ech/device-bindings"
    && (action === "revoke" || action === "purge" || action === "ban")) return true;
  if (pathname === "/api/apps/boi-ech/account-cleanup" && action === "purge") return true;
  if (pathname === "/api/apps/boi-ech/manager-purge" && action === "purge") return true;
  if (pathname === "/api/apps/boi-ech/account-entitlements"
    && new Set(["set-account","set-policy","issue-manager-invite",
      "manager-review-first","manager-review-final","manager-review-changes","set-capacity","ban-account"]).has(action)) return true;
  if (pathname === "/api/apps/boi-ech/cloudflare-preview" && action !== "status") return true;

  // Preserve a fail-closed path for future destructive operation names routed
  // through the central operations endpoint.
  if (pathname === "/api/operations" && /^(?:delete|remove|block|lock|unblock|revoke|publish|release)/i.test(operation)) {
    return true;
  }

  return false;
}

function stepUpRequiredResponse(authenticatorSetupRequired = false) {
  return Response.json(
    {
      ok: false,
      error: authenticatorSetupRequired ? TOTP_STEP_UP_ERRORS["setup-required"].error : "Hãy xác minh Google Authenticator trước khi thực hiện thao tác nhạy cảm.",
      code: "STEP_UP_REQUIRED",
      // The Worker rejects this request before routing it to any mutation handler.
      // An explicit unapplied result is required for a single MFA-safe client retry.
      applied: false,
      stepUpPath: ACCOUNT_PATH,
      stepUpTtlSeconds: STEP_UP_TTL_SECONDS,
      authenticatorSetupRequired,
    },
    {
      status: 403,
      headers: {
        "cache-control": "no-store, private",
        "content-security-policy": "default-src 'none'; frame-ancestors 'none'",
        "x-content-type-options": "nosniff",
      },
    },
  );
}

export async function productionStepUpGate(
  request: Request,
  env: ProductionAuthEnv,
  identity: ProductionIdentity,
): Promise<Response | null> {
  if (request.method !== "POST" && request.method !== "PUT" && request.method !== "PATCH" && request.method !== "DELETE") {
    return null;
  }

  const state = await totpState(env, identity.email);
  const pathname = new URL(request.url).pathname;
  let payload: Record<string, unknown> = {};
  if (request.headers.get("content-type")?.toLowerCase().includes("application/json")) {
    payload = await request.clone().json().catch(() => ({})) as Record<string, unknown>;
  }

  if(pathname==="/api/apps/relax/snapshot"&&text(payload.action)==="command"&&(!state.enabled||!stepUpFresh(identity)))return stepUpRequiredResponse(state.configured&&!state.enabled);
  // Every Owner account/manager mutation requires enrolled, recent 30-minute
  // TOTP—not only first approval. Production must fail closed even for
  // clients that bypass the visible Owner Console.
  if(pathname==="/api/apps/boi-ech/account-entitlements"
    && new Set(["issue-manager-invite","manager-review-first",
      "manager-review-final","manager-review-changes",
      "manager-delete-local","set-account","set-policy"]).has(text(payload.action))
    && (!state.enabled || !stepUpFresh(identity))) return stepUpRequiredResponse(state.configured && !state.enabled);
  // Permanent bans must have an enrolled fresh Owner Authenticator.
  if(pathname==="/api/apps/boi-ech/account-entitlements"
    && text(payload.action)==="ban-account"
    && (!state.enabled||!stepUpFresh(identity)))
    return stepUpRequiredResponse(state.configured&&!state.enabled);
  if(pathname==="/api/apps/boi-ech/device-bindings"
    && text(payload.action)==="ban"
    && (!state.enabled||!stepUpFresh(identity)))
    return stepUpRequiredResponse(state.configured&&!state.enabled);
  // Updating global registration limits affects all future accounts, so
  // enrolled Owner TOTP cannot be bypassed by turning MFA off.
  if(pathname==="/api/apps/boi-ech/account-entitlements"
    && text(payload.action)==="set-capacity"
    && (!state.enabled||!stepUpFresh(identity)))
    return stepUpRequiredResponse(state.configured&&!state.enabled);
  // Permanent account removal requires enrolled and recently verified Owner TOTP.
  // This runs in Cloudflare Worker before the Next.js route; denied request is
  // explicitly unapplied and may safely be resubmitted once after MFA.
  if(pathname==="/api/apps/boi-ech/account-cleanup"
    && text(payload.action)==="purge"&&(!state.enabled||!stepUpFresh(identity)))
    return stepUpRequiredResponse(state.configured&&!state.enabled);
  if(pathname==="/api/apps/boi-ech/manager-purge"
    && text(payload.action)==="purge"&&(!state.enabled||!stepUpFresh(identity)))
    return stepUpRequiredResponse(state.configured&&!state.enabled);
  // Removing a binding is permanently destructive. Unlike read-only inspect,
  // revoke/purge require enrolled Authenticator and a fresh 30-minute Owner step-up.
  // The gate runs before the Next.js route, so a denied action never reaches D1.
  if(pathname==="/api/apps/boi-ech/device-bindings"
    && ["revoke","purge"].includes(text(payload.action))
    && (!state.enabled || !stepUpFresh(identity)))
    return stepUpRequiredResponse(state.configured && !state.enabled);
  if (!state.enabled || stepUpFresh(identity)) return null;
  return sensitiveProductionMutation(pathname, payload) ? stepUpRequiredResponse() : null;
}

export function productionUnauthorized(request: Request) {
  const acceptsHtml = (request.headers.get("accept") ?? "").includes("text/html");
  if (request.method === "GET" && acceptsHtml) return Response.redirect(new URL(LOGIN_PATH, request.url), 303);
  return Response.json(
    { ok: false, error: "production_auth_required" },
    {
      status: 401,
      headers: {
        "cache-control": "no-store, private",
        "content-security-policy": "default-src 'none'; frame-ancestors 'none'",
        "x-content-type-options": "nosniff",
      },
    },
  );
}

export function withProductionIdentity(request: Request, identity: ProductionIdentity) {
  const headers = new Headers(request.headers);
  for (const name of [
    "oai-authenticated-user-id",
    "oai-authenticated-user-email",
    "oai-authenticated-user-full-name",
    "oai-authenticated-user-full-name-encoding",
  ]) headers.delete(name);
  headers.set("oai-authenticated-user-id", `production:${identity.email}`);
  headers.set("oai-authenticated-user-email", identity.email);
  headers.set("oai-authenticated-user-full-name", encodeURIComponent(identity.displayName));
  headers.set("oai-authenticated-user-full-name-encoding", "percent-encoded-utf-8");
  return new Request(request, { headers });
}

export async function productionReadbackAuthorized(request: Request, secretValue: unknown) {
  const secret = text(secretValue);
  if (secret.length < 32) return false;
  const authorization = request.headers.get("authorization")?.trim() ?? "";
  if (!/^Bearer\s+/i.test(authorization)) return false;
  return secureEqual(authorization.replace(/^Bearer\s+/i, "").trim(), secret);
}

export function productionLoginPath() {
  return LOGIN_PATH;
}

export function productionLogoutPath() {
  return LOGOUT_PATH;
}

export function productionAccountPath() {
  return ACCOUNT_PATH;
}

export const PRODUCTION_AUTH_GUARDRAILS = {
  sessionCookie: SESSION_COOKIE,
  sessionTtlSeconds: SESSION_TTL_SECONDS,
  googleSessionIdleSeconds: GOOGLE_SESSION_IDLE_SECONDS,
  googleSessionMaxAgeSeconds: GOOGLE_SESSION_MAX_AGE_SECONDS,
  passwordKdf: "PBKDF2-SHA-256",
  passwordIterations: PASSWORD_ITERATIONS,
  lockAfterFailures: MAX_FAILED_ATTEMPTS,
  lockSeconds: LOCK_SECONDS,
  stepUpTtlSeconds: STEP_UP_TTL_SECONDS,
  sensitiveMutationGate: true,
  sameSite: "Strict",
  httpOnly: true,
} as const;
