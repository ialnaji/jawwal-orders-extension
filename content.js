(() => {
  'use strict';

  // ===== إعدادات قابلة للضبط بعد معاينة الموقع =====
  const CONFIG = {
    // إن عرفت محدد جدول الطلبات ضعه هنا، وإلا يُكتشف أكبر جدول تلقائياً
    ordersTableSelector: null,
    logoutRegex: /تسجيل\s*الخروج|log\s*out|sign\s*out/i,
    minRows: 3
  };

  let panel = null;
  let observer = null;

  // ===== 1) كشف المصادقة: لا حقل كلمة مرور ظاهر + وجود زر خروج أو جدول بيانات =====
  const visible = (el) => !!(el && (el.offsetWidth || el.offsetHeight));

  // المصادقة "تُقفل" بمجرد حدوثها (توكن ملتقط أو زر خروج أو جدول) ولا تُلغى إلا عند ظهور حقل كلمة مرور،
  // حتى لا تختفي اللوحة عند التنقل بين تبويبات الموقع.
  let authed = false;
  function isAuthenticated() {
    if ([...document.querySelectorAll('input[type=password]')].some(visible)) { authed = false; return false; }
    if (!authed) {
      const hasLogout = [...document.querySelectorAll('a,button,span,li')]
        .some((e) => CONFIG.logoutRegex.test(e.textContent || '') && (e.textContent || '').length < 40);
      authed = !!authToken || hasLogout || !!findTable();
    }
    return authed;
  }

  // ===== 2) اكتشاف جدول الطلبات =====
  function findTable() {
    if (CONFIG.ordersTableSelector) return document.querySelector(CONFIG.ordersTableSelector);
    let best = null, bestRows = 0;
    document.querySelectorAll('table').forEach((t) => {
      const n = t.querySelectorAll('tbody tr').length || t.querySelectorAll('tr').length - 1;
      if (n >= CONFIG.minRows && n > bestRows && visible(t)) { best = t; bestRows = n; }
    });
    return best;
  }


  // ===== 4) الواجهة =====
  function buildPanel() {
    panel = document.createElement('div');
    panel.id = 'jom-panel';
    panel.innerHTML = `
      <header><span>مدير الطلبات</span><span>▾</span></header>
      <div class="jom-body">
        <div id="jom-orders-sec" class="jom-sec" style="display:none">
        <b>تنزيل من الخادم (الطلبات)</b>
        <label>من <input id="jom-from" type="date"></label>
        <label>إلى <input id="jom-to" type="date"></label>
        <label>الحالة <select id="jom-status"></select></label>
        <input id="jom-status-other" placeholder="اكتب قيمة الحالة (إنجليزي)" style="display:none">
        <button id="jom-dl-xlsx">تنزيل Excel</button>
        <button id="jom-dl-json">تنزيل JSON</button>
        <div id="jom-api-msg" style="font-size:12px;color:#555"></div>
        </div>
        <div id="jom-users-sec" class="jom-sec" style="display:none">
        <b>تنزيل من الخادم (المستخدمون)</b>
        <div style="font-size:11px;color:#777">اضغط «ابحث» في الموقع بالفلاتر التي تريدها، ثم نزّل نتيجة نفس البحث.</div>
        <button id="jom-users-xlsx">تنزيل Excel</button>
        <button id="jom-users-json">تنزيل JSON</button>
        <div id="jom-users-msg" style="font-size:12px;color:#555"></div>
        </div>
      </div>`;
    document.body.appendChild(panel);

    panel.querySelector('header').onclick = () => panel.classList.toggle('jom-min');
    const today = new Date(), iso = (d) => d.toISOString().slice(0, 10);
    panel.querySelector('#jom-from').value = iso(new Date(today.getFullYear(), today.getMonth(), 1));
    panel.querySelector('#jom-to').value = iso(today);
    panel.querySelector('#jom-dl-xlsx').onclick = () => downloadOrders('xlsx');
    panel.querySelector('#jom-dl-json').onclick = () => downloadOrders('json');
    panel.querySelector('#jom-users-xlsx').onclick = () => downloadUsers('xlsx');
    panel.querySelector('#jom-users-json').onclick = () => downloadUsers('json');
    updateUsersMsg();
    panel.querySelector('#jom-status').onchange = (e) => {
      panel.querySelector('#jom-status-other').style.display = e.target.value === '__other' ? '' : 'none';
    };
    fillStatuses();
  }

  // ===== قائمة الحالات (نفس قائمة الموقع) =====
  // الاسم العربي -> قيمة الـ API. القيم غير المعروفة تُتعلَّم تلقائياً عندما تبحث بالحالة في الموقع نفسه.
  const STATUS_LABELS = ['قيد الإنتظار', 'موافق عليه', 'بانتظار الموافقة المالية', 'ملغي', 'تم الرفض', 'الطلب مكتمل'];
  const STATUS_VALS = {
    'قيد الإنتظار': 'Pending',
    'موافق عليه': 'Approved',
    'بانتظار الموافقة المالية': 'Pending Financial Approval',
    'ملغي': 'Cancelled',
    'تم الرفض': 'Rejected',
    'الطلب مكتمل': 'Completed'
  };
  const STATUS_AR = {};                                   // القيمة -> الاسم العربي (للتصدير)
  const VALS_KEY = 'jom_status_vals';

  function rebuildStatusAr() {
    Object.keys(STATUS_AR).forEach((k) => delete STATUS_AR[k]);
    Object.entries(STATUS_VALS).forEach(([label, v]) => { STATUS_AR[v] = label; });
  }
  rebuildStatusAr();
  chrome.storage.local.get(VALS_KEY, (d) => {
    Object.assign(STATUS_VALS, d[VALS_KEY] || {});
    rebuildStatusAr();
    if (panel) fillStatuses();
  });

  function fillStatuses() {
    const sel = panel.querySelector('#jom-status');
    const prev = sel.value;
    sel.innerHTML = '<option value="">الكل (بدون فلتر)</option>' +
      STATUS_LABELS.map((l) => `<option value="${STATUS_VALS[l] || '?' + l}">${l}${STATUS_VALS[l] ? '' : ' (القيمة غير معروفة)'}</option>`).join('') +
      '<option value="__other">أخرى...</option>';
    sel.value = [...sel.options].some((o) => o.value === prev) ? prev : 'Completed';
  }

  // تعلُّم قيمة الحالة: عندما يرسل الموقع طلب البحث نقرأ status من الرابط والاسم المختار في قائمة الموقع
  function learnStatusFromSiteSearch(url) {
    let st;
    try { st = new URL(url, location.href).searchParams.get('status'); } catch (e) { return; }
    if (!st) return;
    const label = [...document.querySelectorAll('.ng-value-label')]
      .map((e) => e.textContent.trim()).find((t) => STATUS_LABELS.includes(t));
    if (!label || STATUS_VALS[label] === st) return;
    STATUS_VALS[label] = st;
    rebuildStatusAr();
    chrome.storage.local.set({ [VALS_KEY]: STATUS_VALS });
    console.log('[jom] learned status:', label, '=', st);
    if (panel) {
      fillStatuses();
      panel.querySelector('#jom-api-msg').textContent = `تعلّمتُ قيمة «${label}»: ${st}`;
    }
  }

  // ===== ترتيب الأعمدة وتنسيق القيم (حسب جدول الموقع) =====
  const COLUMN_SPEC = [   // بالترتيب الذي يظهر في الملف
    { id: 'count',   label: 'عدد المستخدمين', re: /count|users|subscri|number|qty|total/i },
    { id: 'package', label: 'نوع الحزمة',     re: /package|bundle|plan|offer|product|name|type|desc/i },
    { id: 'renew',   label: 'تجديد',          re: /renew/i },
    { id: 'status',  label: 'حالة الطلب',     re: /status|state/i },
    { id: 'date',    label: 'تاريخ الطلب',    first: /^createdDate$/i, re: /date|time|created/i }
  ];
  const ASSIGN_ORDER = ['status', 'renew', 'date', 'count', 'package'];

  // أعمدة تبويب المستخدمين (أسماء الحقول تخمينية حتى نرى استجابة getUsageReport)
  const USER_SPEC = [
    { id: 'user',      label: 'اسم المستخدم',          re: /user|login|name/i },
    { id: 'package',   label: 'الحزمة',                re: /package|pkg|plan/i },
    { id: 'date1',     label: 'تاريخ إنشاء المستخدم',  re: /creat|insert|register/i },
    { id: 'date2',     label: 'تاريخ أول اتصال',       re: /first|start/i },
    { id: 'date3',     label: 'تاريخ الفصل',           re: /disconnect|logout|end|stop|last/i },
    { id: 'connected', label: 'متصل',                  re: /connect|online|session/i },
    { id: 'sold',      label: 'حالة البيع',            re: /sold|sale|sell/i },
    { id: 'status',    label: 'الحالة',                re: /status|state/i }
  ];
  const USER_ORDER = ['date3', 'date2', 'date1', 'sold', 'connected', 'status', 'package', 'user'];

  function arrangeColumns(rows, forcedPackageCol, SPEC = COLUMN_SPEC, ORDER = ASSIGN_ORDER) {
    const keys = [...new Set(rows.flatMap(Object.keys))];
    const used = new Set(), picked = {};
    if (forcedPackageCol) { used.add(forcedPackageCol); picked.package = forcedPackageCol; }
    ORDER.forEach((id) => {
      if (picked[id]) return;
      const spec = SPEC.find((s) => s.id === id);
      const k = (spec.first && keys.find((x) => !used.has(x) && spec.first.test(x))) || keys.find((x) => !used.has(x) && spec.re.test(x));
      if (k) { used.add(k); picked[id] = k; }
    });
    const cols = [], labels = [], ids = [];
    SPEC.forEach((s) => { if (picked[s.id]) { cols.push(picked[s.id]); labels.push(s.label); ids.push(s.id); } });
    keys.filter((k) => !used.has(k)).forEach((k) => { cols.push(k); labels.push(k); ids.push('other'); });
    return { cols, labels, ids };
  }

  function formatCell(id, v) {
    if (v === null || v === undefined) return '';
    if (id === 'renew' || id === 'connected' || id === 'sold') return v === true || v === 1 || /^(true|yes|1|نعم)$/i.test(String(v)) ? 'نعم' : 'لا';
    if (id === 'status') return STATUS_AR[v] || v;
    if (id === 'package') return pkgMap[String(v)] || v;
    if (String(id).startsWith('date')) {
      if (/^\d{12,13}$/.test(String(v))) {   // طابع زمني بالميلي ثانية
        const d = new Date(Number(v)), p = (n) => String(n).padStart(2, '0');
        return `${p(d.getDate())}-${p(d.getMonth() + 1)}-${d.getFullYear()}`;
      }
      const m = String(v).match(/^(\d{4})-(\d{2})-(\d{2})/);
      return m ? `${m[3]}-${m[2]}-${m[1]}` : v;
    }
    return v;
  }

  // ===== كاتب xlsx بسيط (zip بدون ضغط) =====
  const CRC_T = (() => { const t = []; for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  const crc32 = (b) => { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = CRC_T[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };

  function zip(files) {   // files: {name: string}
    const enc = new TextEncoder(), chunks = [], central = [];
    let offset = 0;
    const u16 = (n) => [n & 255, (n >> 8) & 255];
    const u32 = (n) => [n & 255, (n >> 8) & 255, (n >> 16) & 255, (n >>> 24) & 255];
    Object.entries(files).forEach(([name, content]) => {
      const nb = enc.encode(name), data = enc.encode(content), crc = crc32(data);
      const head = new Uint8Array([0x50, 0x4b, 3, 4, 20, 0, 0, 8, 0, 0, 0, 0, 0x21, 0, ...u32(crc), ...u32(data.length), ...u32(data.length), ...u16(nb.length), 0, 0]);
      chunks.push(head, nb, data);
      central.push(new Uint8Array([0x50, 0x4b, 1, 2, 20, 0, 20, 0, 0, 8, 0, 0, 0, 0, 0x21, 0, ...u32(crc), ...u32(data.length), ...u32(data.length), ...u16(nb.length), 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, ...u32(offset)]), nb);
      offset += head.length + nb.length + data.length;
    });
    const cdSize = central.reduce((s, c) => s + c.length, 0), n = Object.keys(files).length;
    const end = new Uint8Array([0x50, 0x4b, 5, 6, 0, 0, 0, 0, ...u16(n), ...u16(n), ...u32(cdSize), ...u32(offset), 0, 0]);
    return new Blob([...chunks, ...central, end], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  }

  function buildXlsx(labels, ids, rows, sheetName = 'الطلبات') {
    const X = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const colName = (i) => String.fromCharCode(65 + i);
    const cell = (i, r, v, s) => {
      const ref = colName(i) + r;
      if (typeof v === 'number' && isFinite(v)) return `<c r="${ref}" s="${s}"><v>${v}</v></c>`;
      return `<c r="${ref}" s="${s}" t="inlineStr"><is><t xml:space="preserve">${X(v)}</t></is></c>`;
    };
    const widths = labels.map((l, i) => Math.min(60, Math.max(l.length + 4, ...rows.map((r) => String(r[i] ?? '').length + 3), 12)));
    let sheetRows = `<row r="1" ht="24" customHeight="1">${labels.map((l, i) => cell(i, 1, l, 1)).join('')}</row>`;
    rows.forEach((r, ri) => {
      const s = ri % 2 ? 3 : 2;
      sheetRows += `<row r="${ri + 2}">${r.map((v, i) => cell(i, ri + 2, v, s)).join('')}</row>`;
    });
    const last = colName(labels.length - 1) + (rows.length + 1);
    const sheet = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView rightToLeft="1" workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData>${sheetRows}</sheetData><autoFilter ref="A1:${last}"/></worksheet>`;
    const styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Arial"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Arial"/></font></fonts><fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF76BC21"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFF1F8E8"/></patternFill></fill></fills><borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left style="thin"><color rgb="FFC8C8C8"/></left><right style="thin"><color rgb="FFC8C8C8"/></right><top style="thin"><color rgb="FFC8C8C8"/></top><bottom style="thin"><color rgb="FFC8C8C8"/></bottom><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="4"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf><xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf><xf numFmtId="0" fontId="0" fillId="3" borderId="1" xfId="0" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf></cellXfs></styleSheet>`;
    return zip({
      '[Content_Types].xml': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>',
      '_rels/.rels': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
      'xl/workbook.xml': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="' + X(sheetName) + '" sheetId="1" r:id="rId1"/></sheets></workbook>',
      'xl/_rels/workbook.xml.rels': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>',
      'xl/styles.xml': styles,
      'xl/worksheets/sheet1.xml': sheet
    });
  }

  // ===== أسماء الحزم بالعربية (من getPackagesWifiList) =====
  let pkgListCache = null;
  let pkgMap = {};
  const PKG_API = 'https://esales.jawwal.ps/PaltelJawwalSalesAPIProxy/getPackagesWifiList';
  const isArabic = (v) => typeof v === 'string' && /[؀-ۿ]/.test(v);

  async function getPackageList(headers) {
    if (pkgListCache) return pkgListCache;
    const res = await fetch(PKG_API, { headers, credentials: 'include' });
    if (!res.ok) throw new Error('packages ' + res.status);
    pkgListCache = extractRows(await res.json()).map((r) => flatten(r));
    return pkgListCache;
  }

  // يبحث عن (عمود في الطلبات، حقل في قائمة الحزم) تتطابق قيمهما، ثم يأخذ الاسم العربي من نفس عنصر الحزمة
  function matchPackages(rows, list) {
    if (!list.length) return null;
    const skip = /count|users|renew|status|state|date|time/i;
    const orderKeys = [...new Set(rows.flatMap(Object.keys))].filter((k) => !skip.test(k));
    const itemKeys = [...new Set(list.flatMap(Object.keys))];
    let best = null;
    orderKeys.forEach((ok) => {
      const vals = new Set(rows.map((r) => r[ok]).filter((v) => v !== null && v !== undefined && v !== '').map(String));
      if (!vals.size) return;
      itemKeys.forEach((ik) => {
        const hit = new Set(list.map((it) => String(it[ik])).filter((v) => vals.has(v)));
        if (hit.size && (!best || hit.size > best.hits)) best = { col: ok, key: ik, hits: hit.size };
      });
    });
    if (!best) return null;
    const cand = itemKeys.filter((k) => k !== best.key && list.some((it) => isArabic(it[k])));
    const labelKey = cand.find((k) => /ar/i.test(k) && !/(^|[^a-z])en/i.test(k)) || cand[0];
    if (!labelKey) return null;
    const map = {};
    list.forEach((it) => { if (isArabic(it[labelKey])) map[String(it[best.key])] = String(it[labelKey]).trim(); });
    return { col: best.col, map, info: best.col + ' ← ' + best.key + ' / ' + labelKey };
  }

  // ===== تنزيل البيانات من الـ API =====
  let authToken = '';
  const seenEndpoints = new Set();
  window.addEventListener('message', (e) => {
    const d = e.data;
    if (e.source !== window || !d || d.source !== 'jom') return;
    if (d.type === 'AUTH') authToken = d.value;
    if (d.type === 'API') {
      const path = String(d.url).split('?')[0].split('/').pop();
      if (!seenEndpoints.has(path)) { seenEndpoints.add(path); console.log('[jom] API endpoint:', path); }
      if (path === 'getPackagesWifiList') pkgListCache = extractRows(d.data).map((r) => flatten(r));
    }
    if (d.type === 'ORDERS_REQ') learnStatusFromSiteSearch(d.url);
    if (d.type === 'USAGE_REQ') { usageReq = { url: d.url, method: d.method, body: d.body }; updateUsersMsg(); }
  });

  // آخر طلب بحث أرسله الموقع في تبويب المستخدمين (المعاملات مشفّرة من الموقع، لذلك نعيد إرساله كما هو)
  let usageReq = null;
  function updateUsersMsg() {
    if (!panel) return;
    panel.querySelector('#jom-users-msg').textContent = usageReq
      ? 'تم التقاط آخر بحث. جاهز للتنزيل.'
      : 'لم يُلتقط أي بحث بعد.';
  }

  // تبديل الأقسام حسب التبويب المفتوح (بالنص الظاهر في الصفحة)
  function applyView() {
    if (!panel) return;
    const text = document.body.innerText || '';
    const view = text.includes('تصدير مستخدمين') ? 'users' : text.includes('حالة الطلب') ? 'orders' : 'other';
    panel.querySelector('#jom-orders-sec').style.display = view === 'orders' ? 'flex' : 'none';
    panel.querySelector('#jom-users-sec').style.display = view === 'users' ? 'flex' : 'none';
  }
  // اطلب من سكربت الصفحة إعادة إرسال ما التقطه قبل جاهزيتنا
  window.postMessage({ source: 'jom-content', type: 'READY' }, location.origin);


  const API = 'https://esales.jawwal.ps/PaltelJawwalSalesAPIProxy/getUserOrders';
  const dmy = (iso) => iso.split('-').reverse().join('/');   // 2026-12-01 -> 01/12/2026

  function flatten(o, prefix = '', out = {}) {
    if (o && typeof o === 'object' && !Array.isArray(o)) {
      Object.entries(o).forEach(([k, v]) => flatten(v, prefix ? prefix + '.' + k : k, out));
    } else out[prefix] = Array.isArray(o) ? JSON.stringify(o) : o;
    return out;
  }

  function extractRows(data) {
    // الاستجابات من الشكل {status, data: {result: [...]}}: نبحث عن أول مصفوفة كائنات (أو مصفوفة فارغة) بعمق
    let found = null;
    (function walk(n, depth) {
      if (found || !n || typeof n !== 'object' || depth > 5) return;
      if (Array.isArray(n)) {
        if (!n.length || (n[0] && typeof n[0] === 'object')) found = n;
        return;
      }
      if (Array.isArray(n.result)) { found = n.result; return; }
      Object.values(n).forEach((x) => walk(x, depth + 1));
    })(data, 0);
    return found || (data && typeof data === 'object' ? [data] : []);
  }

  function saveFile(name, text, type) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type }));
    a.download = name;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  async function downloadOrders(fmt) {
    const msg = panel.querySelector('#jom-api-msg');
    const from = panel.querySelector('#jom-from').value;
    const to = panel.querySelector('#jom-to').value;
    let status = panel.querySelector('#jom-status').value;
    if (status === '__other') status = panel.querySelector('#jom-status-other').value.trim();
    if (status.startsWith('?')) {
      msg.textContent = 'قيمة هذه الحالة غير معروفة بعد: اخترها في قائمة الموقع واضغط «ابحث» مرة واحدة لتتعلمها الإضافة.';
      return;
    }
    if (!from || !to) { msg.textContent = 'حدد التاريخين.'; return; }
    const url = `${API}?from=${encodeURIComponent(dmy(from))}&to=${encodeURIComponent(dmy(to))}` +
      (status ? `&status=${encodeURIComponent(status)}` : '');
    const headers = { accept: 'application/json, text/plain, */*' };
    if (authToken) headers.authorization = authToken;
    msg.textContent = 'جارٍ التنزيل...';
    try {
      const res = await fetch(url, { headers, credentials: 'include' });
      if (res.status === 401 || res.status === 403) {
        msg.textContent = 'غير مصرّح. اضغط «ابحث» في الموقع مرة واحدة ثم أعد المحاولة (لالتقاط التوكن).';
        return;
      }
      if (!res.ok) { msg.textContent = 'خطأ من الخادم: ' + res.status; return; }
      const data = await res.json();
      const name = `orders-${from}_${to}${status ? '-' + status : ''}`;
      await finishExport({ data, fmt, name, msg, headers, spec: COLUMN_SPEC, order: ASSIGN_ORDER, sheet: 'الطلبات' });
    } catch (err) {
      msg.textContent = 'فشل الطلب: ' + err.message;
    }
  }

  // تصدير مشترك: JSON أو Excel منسّق مع أسماء الحزم العربية
  async function finishExport({ data, fmt, name, msg, headers, spec, order, sheet }) {
    if (fmt === 'json') {
      saveFile(name + '.json', JSON.stringify(data, null, 2), 'application/json');
      msg.textContent = 'تم تنزيل JSON.';
      return;
    }
    const rows = extractRows(data).map((r) => flatten(r));
    if (!rows.length) { msg.textContent = 'لا توجد بيانات.'; return; }
    let pkgNote = '';
    pkgMap = {};
    let forcedCol = null;
    try {
      const pm = matchPackages(rows, await getPackageList(headers));
      if (pm) { pkgMap = pm.map; forcedCol = pm.col; console.log('[jom] package mapping:', pm.info); }
      else pkgNote = ' (تعذّر ربط أسماء الحزم العربية)';
    } catch (err) { pkgNote = ' (تعذّر جلب قائمة الحزم)'; }
    const { cols, labels, ids } = arrangeColumns(rows, forcedCol, spec, order);
    const table2d = rows.map((r) => cols.map((c, i) => formatCell(ids[i], r[c])));
    const blob = buildXlsx(labels, ids, table2d, sheet);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name + '.xlsx';
    a.click();
    URL.revokeObjectURL(a.href);
    msg.textContent = `تم تنزيل ${rows.length} صف.${pkgNote} الأعمدة: ${cols.join(', ')}`;
  }

  // تبويب المستخدمين: إعادة إرسال آخر بحث التقطناه من الموقع
  async function downloadUsers(fmt) {
    const msg = panel.querySelector('#jom-users-msg');
    if (!usageReq) { msg.textContent = 'اضغط «ابحث» في الموقع مرة واحدة أولاً.'; return; }
    const headers = { accept: 'application/json, text/plain, */*' };
    if (authToken) headers.authorization = authToken;
    const init = { method: usageReq.method || 'GET', headers: Object.assign({}, headers), credentials: 'include' };
    if (usageReq.body) { init.body = usageReq.body; init.headers['content-type'] = 'application/json'; }
    msg.textContent = 'جارٍ التنزيل...';
    try {
      const res = await fetch(new URL(usageReq.url, location.href).href, init);
      if (res.status === 401 || res.status === 403) { msg.textContent = 'غير مصرّح. اضغط «ابحث» في الموقع ثم أعد المحاولة.'; return; }
      if (!res.ok) { msg.textContent = 'خطأ من الخادم: ' + res.status; return; }
      const data = await res.json();
      await finishExport({ data, fmt, name: `users-${new Date().toISOString().slice(0, 10)}`, msg, headers,
        spec: USER_SPEC, order: USER_ORDER, sheet: 'المستخدمون' });
    } catch (err) {
      msg.textContent = 'فشل الطلب: ' + err.message;
    }
  }

  // ===== 5) التشغيل بعد المصادقة + متابعة تغيّر الصفحة (SPA) =====
  let timer = null;
  function tick() {
    if (!isAuthenticated()) {
      if (panel) { panel.remove(); panel = null; }
      return;
    }
    if (panel && !document.body.contains(panel)) panel = null;   // أزالها الموقع أثناء إعادة الرسم
    if (!panel) buildPanel();
    applyView();
  }

  async function init() {
    observer = new MutationObserver(() => {
      clearTimeout(timer);
      timer = setTimeout(tick, 400);   // تجميع التغييرات لتفادي الحمل
    });
    observer.observe(document.body, { childList: true, subtree: true });
    tick();
  }

  init();
})();
