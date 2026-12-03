/*
 Cloudflare Pages Function — Warehouse Control
 Environment variables (Pages > Settings > Variables and Secrets, simpan sebagai Secret):
   SPREADSHEET_ID, GOOGLE_SERVICE_ACCOUNT_EMAIL, GOOGLE_PRIVATE_KEY,
   SESSION_SECRET (string acak panjang), ADMIN_USERNAME + ADMIN_PASSWORD (= akun SUPERADMIN)
 Spreadsheet harus di-share (Editor) ke GOOGLE_SERVICE_ACCOUNT_EMAIL.
*/
const COLS = ['items', 'wh', 'proj', 'ppl', 'sup', 'open', 'in', 'out', 'ret', 'trf', 'opn', 'ast', 'mnt', 'req', 'fc', 'log', 'users', 'regs'];
const R = c => encodeURIComponent("'" + c + "'"); // nama tab dikutip agar aman (mis. tab 'in', 'open')
const DATA = COLS.filter(c => !['users', 'regs'].includes(c));
const enc = s => new TextEncoder().encode(s);
const b64 = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const J = (o, s = 200, h = {}) => new Response(JSON.stringify(o), { status: s, headers: { 'content-type': 'application/json', ...h } });
const CK = (v, a) => `wh=${v}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=${a}`;

const hmac = async (k, d) => b64(await crypto.subtle.sign('HMAC',
  await crypto.subtle.importKey('raw', enc(k), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']), enc(d)));
const pw = async (p, salt) => b64(await crypto.subtle.deriveBits(
  { name: 'PBKDF2', salt: enc(salt), iterations: 100000, hash: 'SHA-256' },
  await crypto.subtle.importKey('raw', enc(p), 'PBKDF2', false, ['deriveBits']), 256));

async function mkToken(o, secret) { const p = b64(enc(JSON.stringify(o))); return p + '.' + await hmac(secret, p); }
async function session(req, env) {
  const m = (req.headers.get('cookie') || '').match(/(?:^|;\s*)wh=([^;]+)/);
  if (!m) return null;
  const [p, sig] = m[1].split('.');
  if (!p || sig !== await hmac(env.SESSION_SECRET, p)) return null;
  try { const o = JSON.parse(atob(p.replace(/-/g, '+').replace(/_/g, '/'))); return o.e > Date.now() ? o : null; } catch { return null; }
}

// ---- Google Sheets ----
let TOKEN, TOKEN_EXP = 0;
async function googleToken(env) {
  const n = Math.floor(Date.now() / 1000);
  const head = b64(enc(JSON.stringify({ alg: 'RS256', typ: 'JWT' })));
  const claim = b64(enc(JSON.stringify({ iss: env.GOOGLE_SERVICE_ACCOUNT_EMAIL, scope: 'https://www.googleapis.com/auth/spreadsheets', aud: 'https://oauth2.googleapis.com/token', iat: n, exp: n + 3600 })));
  const pem = env.GOOGLE_PRIVATE_KEY.replace(/\\n/g, '\n').replace(/-----[^-]+-----|\s/g, '');
  const der = Uint8Array.from(atob(pem), ch => ch.charCodeAt(0));
  const key = await crypto.subtle.importKey('pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const sig = b64(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, enc(head + '.' + claim)));
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: 'grant_type=urn:ietf:params:oauth:grant-type:jwt-bearer&assertion=' + head + '.' + claim + '.' + sig
  });
  const d = await r.json();
  if (!d.access_token) throw new Error('Auth Google gagal: ' + (d.error_description || d.error));
  return d.access_token;
}
async function G(env, path, method = 'GET', body) {
  if (Date.now() > TOKEN_EXP) { TOKEN = await googleToken(env); TOKEN_EXP = Date.now() + 3000e3; }
  const r = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${env.SPREADSHEET_ID}${path}`, {
    method, headers: { authorization: 'Bearer ' + TOKEN, 'content-type': 'application/json' }, body: body && JSON.stringify(body)
  });
  if (!r.ok) throw new Error('Sheets ' + r.status + ': ' + (await r.text()).slice(0, 200));
  return r.json();
}
async function ensureTabs(env) {
  const m = await G(env, '?fields=sheets.properties.title');
  const have = m.sheets.map(s => s.properties.title), miss = COLS.filter(c => !have.includes(c));
  if (miss.length) {
    await G(env, ':batchUpdate', 'POST', { requests: miss.map(title => ({ addSheet: { properties: { title } } })) });
    for (const [t, h] of [['users', ['username', 'hash', 'role']], ['regs', ['username', 'hash', 'nama', 'tgl', 'status']]])
      if (miss.includes(t)) await G(env, `/values/${R(t)}!A1?valueInputOption=RAW`, 'PUT', { values: [h] });
  }
}
async function getUsers(env) {
  try { const r = await G(env, `/values/${R('users')}?valueRenderOption=UNFORMATTED_VALUE`); return (r.values || []).slice(1).map(([username, hash, role]) => ({ username, hash, role })); }
  catch { return []; }
}
async function putUsers(env, list) {
  await G(env, `/values/${R('users')}:clear`, 'POST', {});
  await G(env, `/values/${R('users')}!A1?valueInputOption=RAW`, 'PUT', { values: [['username', 'hash', 'role'], ...list.map(x => [x.username, x.hash, x.role])] });
}

async function getRegs(env) {
  try { const r = await G(env, `/values/${R('regs')}?valueRenderOption=UNFORMATTED_VALUE`); return (r.values || []).slice(1).map(([username, hash, nama, tgl, status]) => ({ username, hash, nama, tgl, status })); }
  catch { return []; }
}
async function putRegs(env, list) {
  await G(env, `/values/${R('regs')}:clear`, 'POST', {});
  await G(env, `/values/${R('regs')}!A1?valueInputOption=RAW`, 'PUT', { values: [['username', 'hash', 'nama', 'tgl', 'status'], ...list.map(x => [x.username, x.hash || '', x.nama, x.tgl, x.status])] });
}

export async function onRequest({ request, env, next }) {
  const p = new URL(request.url).pathname;
  if (!p.startsWith('/api/')) return next();
  for (const k of ['SPREADSHEET_ID', 'GOOGLE_SERVICE_ACCOUNT_EMAIL', 'GOOGLE_PRIVATE_KEY', 'SESSION_SECRET', 'ADMIN_USERNAME', 'ADMIN_PASSWORD'])
    if (!env[k]) return J({ error: 'Environment variable belum diisi: ' + k }, 500);
  try {
    const post = request.method === 'POST', b = post ? await request.json().catch(() => ({})) : {};

    if (p === '/api/login' && post) {
      const u = String(b.u || '').trim(), pass = String(b.p || ''); let role = null;
      if (u === env.ADMIN_USERNAME && pass === env.ADMIN_PASSWORD) role = 'superadmin';
      else {
        const x = (await getUsers(env)).find(y => y.username === u);
        if (x) { const [salt, h] = x.hash.split(':'); if (await pw(pass, salt) === h) role = x.role; }
      }
      if (!role) {
        for (const g of (await getRegs(env)).filter(x => x.username === u && x.status === 'pending')) {
          const [salt, h] = g.hash.split(':');
          if (await pw(pass, salt) === h) return J({ error: 'Akun masih menunggu persetujuan superadmin' }, 403);
        }
        return J({ error: 'Username atau password salah' }, 401);
      }
      return J({ ok: 1 }, 200, { 'set-cookie': CK(await mkToken({ u, r: role, e: Date.now() + 12 * 3600e3 }, env.SESSION_SECRET), 43200) });
    }
    if (p === '/api/logout') return J({ ok: 1 }, 200, { 'set-cookie': CK('', 0) });

    if (p === '/api/register' && post) {
      const u = String(b.u || '').trim(), n = String(b.n || '').trim().slice(0, 60), pass = String(b.p || '');
      if (!/^[\w.-]{3,30}$/.test(u) || !n || pass.length < 8) return J({ error: 'Isi nama, username (3-30 karakter) dan password minimal 8 karakter' }, 400);
      await ensureTabs(env);
      const regs = await getRegs(env);
      if (u === env.ADMIN_USERNAME || (await getUsers(env)).some(x => x.username === u) || regs.some(x => x.username === u && x.status === 'pending'))
        return J({ error: 'Username sudah dipakai atau sedang diajukan' }, 409);
      if (regs.filter(x => x.status === 'pending').length >= 100) return J({ error: 'Antrean permintaan penuh, hubungi superadmin' }, 429);
      const salt = crypto.randomUUID().replace(/-/g, '');
      regs.push({ username: u, hash: salt + ':' + await pw(pass, salt), nama: n, tgl: new Date().toISOString().slice(0, 10), status: 'pending' });
      await putRegs(env, regs);
      return J({ ok: 1 });
    }

    const S = await session(request, env);
    if (!S) return J({ error: 'Belum login atau sesi berakhir' }, 401);
    if (p === '/api/me') return J({ me: { u: S.u, r: S.r } });

    if (p === '/api/data') {
      await ensureTabs(env);
      const r = await G(env, '/values:batchGet?' + DATA.map(c => 'ranges=' + R(c)).join('&') + '&valueRenderOption=UNFORMATTED_VALUE'), o = {};
      r.valueRanges.forEach((v, i) => {
        const [h, ...rows] = v.values || [[]];
        o[DATA[i]] = rows.map(row => Object.fromEntries(h.map((k, j) => [k, row[j] ?? ''])));
      });
      return J(o);
    }
    if (p === '/api/save' && post) {
      if (!DATA.includes(b.col) || !Array.isArray(b.keys) || !Array.isArray(b.rows)) return J({ error: 'Data tidak valid' }, 400);
      const ks = b.keys.map(String);
      // Tulis data baru terlebih dahulu. Jangan kosongkan seluruh tab sebelum
      // penulisan berhasil, karena kegagalan PUT sebelumnya dapat menghapus data.
      const previous = await G(env, `/values/${R(b.col)}?valueRenderOption=UNFORMATTED_VALUE`);
      const previousRows = (previous.values || []).length;
      const values = [ks, ...b.rows.map(r => ks.map(k => r[k] ?? ''))];
      await G(env, `/values/${R(b.col)}!A1?valueInputOption=RAW`, 'PUT', { values });
      // Bersihkan hanya sisa baris lama setelah penulisan baru berhasil.
      const lastWrittenRow = values.length;
      if (previousRows > lastWrittenRow) {
        await G(env, `/values/${R(b.col)}!A${lastWrittenRow + 1}:ZZ${previousRows}:clear`, 'POST', {});
      }
      return J({ ok: 1, savedRows: b.rows.length });
    }

    if (['/api/users', '/api/user', '/api/regs', '/api/decide'].includes(p)) {
      if (S.r !== 'superadmin') return J({ error: 'Khusus superadmin' }, 403);
      if (p === '/api/regs') return J({ regs: (await getRegs(env)).filter(x => x.status === 'pending').map(({ hash, ...r }) => r) });
      if (p === '/api/decide' && post) {
        const u = String(b.u || ''), regs = await getRegs(env), r = regs.find(x => x.username === u && x.status === 'pending');
        if (!r) return J({ error: 'Permintaan tidak ditemukan' }, 404);
        if (b.ok) {
          const list = (await getUsers(env)).filter(x => x.username !== u);
          list.push({ username: u, hash: r.hash, role: b.r === 'admin' ? 'admin' : 'staff' });
          await putUsers(env, list);
        }
        r.status = b.ok ? 'disetujui' : 'ditolak'; r.hash = '';
        await putRegs(env, regs);
        return J({ ok: 1 });
      }
      if (p === '/api/users') return J({ users: (await getUsers(env)).map(({ username, role }) => ({ username, role })) });
      const u = String(b.u || '').trim();
      if (!/^[\w.-]{3,30}$/.test(u)) return J({ error: 'Username 3-30 karakter (huruf, angka, . _ -)' }, 400);
      let list = (await getUsers(env)).filter(x => x.username !== u);
      if (!b.del) {
        if (String(b.p || '').length < 8) return J({ error: 'Password minimal 8 karakter' }, 400);
        const salt = crypto.randomUUID().replace(/-/g, '');
        list.push({ username: u, hash: salt + ':' + await pw(b.p, salt), role: b.r === 'admin' ? 'admin' : 'staff' });
      }
      await putUsers(env, list);
      return J({ ok: 1 });
    }
    return J({ error: 'Not found' }, 404);
  } catch (e) { return J({ error: e.message }, 500); }
}

