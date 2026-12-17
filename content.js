(() => {
  'use strict';

  // ===== 1) الواجهة: لوحة مستقلة تماماً عن واجهة الموقع =====
  // - تعيش داخل Shadow DOM مغلق: لا تصلها تنسيقات الموقع ولا سكربتاته.
  // - مركّبة على <html> لا على <body>: لا يحذفها الموقع عند إعادة رسم صفحته.
  // - لها تبويباتها الخاصة: لا تتبدّل أقسامها بتبدّل تبويبات الموقع.
  const STYLE = `
    .panel{position:fixed;top:80px;left:12px;z-index:2147483647;width:260px;box-sizing:border-box;overflow:hidden;background:#fff;color:#222;border:1px solid #c9c9c9;border-radius:8px;box-shadow:0 4px 16px rgba(0,0,0,.2);font:13px/1.5 Tahoma,Arial,sans-serif;direction:rtl;text-align:right}
    header{display:flex;justify-content:space-between;align-items:center;padding:6px 10px;background:#e4002b;color:#fff;cursor:pointer;font-weight:bold;user-select:none}
    .arrow{transition:transform .15s}
    .min .arrow{transform:rotate(90deg)}
    .min nav,.min .body,.min footer{display:none}
    nav{display:flex;background:#fafafa;border-bottom:1px solid #ddd}
    nav button{flex:1 1 auto;margin:0;padding:7px 3px;white-space:nowrap;border:0;border-bottom:2px solid transparent;background:none;color:#555;font:inherit;cursor:pointer}
    nav button:hover{background:#f0f0f0}
    nav button.on{color:#e4002b;border-bottom-color:#e4002b;background:#fff;font-weight:bold}
    .body{padding:10px}
    .sec{display:none;flex-direction:column;gap:8px}
    .sec.on{display:flex}
    label{display:flex;flex-direction:column;gap:2px}
    input,select,.act{font:inherit;margin:0;padding:4px 6px;border:1px solid #bbb;border-radius:4px;width:100%;box-sizing:border-box;background:#fff;color:#222}
    .act{background:#f4f4f4;cursor:pointer}
    .act:hover{background:#e8e8e8}
    .act:disabled{opacity:.6;cursor:wait}
    input[type=file]{padding:3px;font-size:12px}
    .msg{font-size:12px;color:#555;word-break:break-word;white-space:pre-line}
    .hint{font-size:11px;color:#777}
    footer{display:flex;align-items:center;gap:6px;padding:5px 10px;border-top:1px solid #eee;font-size:11px;color:#777}
    .dot{flex:none;width:8px;height:8px;border-radius:50%;background:#bbb}
    .dot.ok{background:#2e9e44}
    [hidden]{display:none!important}`;

  let host = null;   // العنصر المضيف في صفحة الموقع
  let ui = null;     // جذر الـ Shadow DOM (كل عناصر اللوحة بداخله)
  const $ = (id) => ui.getElementById(id);

  // حالة الواجهة (التبويب المفتوح والتصغير) محفوظة بين الزيارات
  const UI_KEY = 'jom_ui';
  const uiState = { tab: 'orders', min: false };
  const saveUi = () => chrome.storage.local.set({ [UI_KEY]: uiState });

  // تاريخ محلي YYYY-MM-DD (toISOString يحوّل إلى UTC فيرجع يوماً للوراء في توقيت فلسطين)
  const localIso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

  function buildPanel() {
    host = document.createElement('jom-root');
    host.style.setProperty('all', 'initial', 'important');   // لا يرث المضيف أي تنسيق من الموقع
    ui = host.attachShadow({ mode: 'closed' });
    ui.innerHTML = `<style>${STYLE}</style>
      <div class="panel" id="jom-box">
        <header id="jom-head"><span>مدير الطلبات</span><span class="arrow">▾</span></header>
        <nav>
          <button data-tab="orders">الطلبات</button>
          <button data-tab="users">المستخدمين</button>
          <button data-tab="files">الملفات المصدّرة</button>
        </nav>
        <div class="body">
          <section class="sec" data-sec="orders">
            <label>من <input id="jom-from" type="date"></label>
            <label>إلى <input id="jom-to" type="date"></label>
            <label>الحالة <select id="jom-status"></select></label>
            <input id="jom-status-other" placeholder="اكتب قيمة الحالة (إنجليزي)" hidden>
            <button class="act" id="jom-dl-xlsx">تنزيل Excel</button>
            <button class="act" id="jom-dl-json">تنزيل JSON</button>
            <div class="msg" id="jom-api-msg"></div>
          </section>
          <section class="sec" data-sec="users">
            <label>اسم المستخدم <input id="jom-u-name" placeholder="الكل"></label>
            <label>الحالة <select id="jom-u-status">
              <option value="">الكل</option><option value="Active">فعال</option><option value="Disconnected">غير فعال</option>
            </select></label>
            <label>الحزمة <select id="jom-u-pkg"><option value="">الكل</option></select></label>
            <label>تم بيعه <select id="jom-u-sold">
              <option value="">الكل</option><option value="Y">نعم</option><option value="N">لا</option>
            </select></label>
            <button class="act" id="jom-users-xlsx">تنزيل Excel</button>
            <button class="act" id="jom-users-json">تنزيل JSON</button>
            <div class="msg" id="jom-users-msg"></div>
          </section>
          <section class="sec" data-sec="files">
            <label>ملف المستخدمين (Excel أو CSV أو JSON)
              <input id="jom-f-file" type="file" accept=".xlsx,.csv,.txt,.json">
            </label>
            <div class="hint">يكفي عمود «إسم المستخدم». تبحث الإضافة في كل ملفات «الملفات التي تم تصديرها» وتضيف لكل مستخدم كلمة مروره والملف الذي وُجد فيه.</div>
            <button class="act" id="jom-f-run">ابحث عن كلمات المرور</button>
            <div class="msg" id="jom-f-msg"></div>
          </section>
        </div>
        <footer><span class="dot" id="jom-dot"></span><span id="jom-auth"></span></footer>
      </div>`;

    // لا نترك ضغطات المفاتيح داخل اللوحة تصل لاختصارات الموقع
    ['keydown', 'keyup', 'keypress'].forEach((t) => $('jom-box').addEventListener(t, (e) => e.stopPropagation()));

    $('jom-head').onclick = () => { uiState.min = !uiState.min; applyUi(); saveUi(); };
    ui.querySelectorAll('[data-tab]').forEach((b) => {
      b.onclick = () => { uiState.tab = b.dataset.tab; applyUi(); saveUi(); };
    });

    const today = new Date();
    $('jom-from').value = localIso(new Date(today.getFullYear(), today.getMonth(), 1));
    $('jom-to').value = localIso(today);
    $('jom-dl-xlsx').onclick = () => downloadOrders('xlsx');
    $('jom-dl-json').onclick = () => downloadOrders('json');
    $('jom-users-xlsx').onclick = () => downloadUsers('xlsx');
    $('jom-users-json').onclick = () => downloadUsers('json');
    $('jom-f-run').onclick = findPasswords;
    $('jom-status').onchange = (e) => { $('jom-status-other').hidden = e.target.value !== '__other'; };
    fillStatuses();
    fillPkgOptions();
    updateAuth();
    applyUi();
  }

  function applyUi() {
    $('jom-box').classList.toggle('min', uiState.min);
    ui.querySelectorAll('[data-tab]').forEach((b) => b.classList.toggle('on', b.dataset.tab === uiState.tab));
    ui.querySelectorAll('[data-sec]').forEach((s) => s.classList.toggle('on', s.dataset.sec === uiState.tab));
    if (uiState.tab === 'users' && !uiState.min) ensurePackages();
  }

  // مؤشر في أسفل اللوحة: هل الإضافة تملك توكن الدخول؟
  function updateAuth() {
    if (!ui) return;
    const ok = !!bearer();
    $('jom-dot').classList.toggle('ok', ok);
    $('jom-auth').textContent = ok ? 'متصل بجلسة الدخول' : 'سجّل الدخول في الموقع أولاً';
    if (ok && uiState.tab === 'users') ensurePackages();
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
    if (ui) fillStatuses();
  });

  function fillStatuses() {
    const sel = $('jom-status');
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
    if (ui) {
      fillStatuses();
      $('jom-api-msg').textContent = `تعلّمتُ قيمة «${label}»: ${st}`;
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

  // أعمدة تبويب المستخدمين: حقول getUsageReport الفعلية بترتيب جدول الموقع وتنسيقه.
  // أي حقل آخر يصل من الخادم (id, groupname, ...) يُضاف بعدها باسمه الأصلي.
  const USER_STATUS_AR = { Active: 'فعال', Disconnected: 'غير فعال' };
  const yesNo = (v) => v === true || v === 'Y' || v === 'true' || v === 1 || v === '1' ? 'نعم'
    : v === false || v === 'N' || v === 'false' || v === 0 || v === '0' ? 'لا' : (v ?? '');
  // التواريخ تصل بصيغتين: «15/12/2026 10:00:00» و«2026-12-15 10:00:00.0»، نوحّدها على الأولى
  const fmtDate = (v) => {
    const m = typeof v === 'string' && v.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}:\d{2}:\d{2})/);
    return m ? `${m[3]}/${m[2]}/${m[1]} ${m[4]}` : v;
  };
  // بعض أسماء الحزم تبدأ بمحارف عرض صفري مخفية تُفسد الفلترة والترتيب في Excel
  const cleanText = (v) => typeof v === 'string' ? v.replace(/[​-‍﻿]/g, '').trim() : v;
  const toNum = (v) => typeof v === 'string' && /^\d+$/.test(v) ? Number(v) : v;
  const USER_COLS = [
    ['username',          'إسم المستخدم'],
    ['createdDate',       'تاريخ إنشاء المستخدم', fmtDate],
    ['startUse',          'تاريخ أول اتصال', fmtDate],
    ['disconnectDate',    'تاريخ الفصل', fmtDate],
    ['isOnline',          'متصل', (v) => v === 'Y' ? 'نعم' : 'لا'],
    ['delivered',         'حالة البيع', (v) => v === 'N' ? 'غير مباع' : 'تم بيعه'],
    ['status',            'الحالة', (v) => USER_STATUS_AR[v] || v],
    ['pkgName',           'اسم الحزمة', cleanText],
    ['pkgTime',           'وقت الحزمة'],
    ['lastRenewalDate',   'تاريخ آخر تجديد', fmtDate],
    ['numberOfRenewals',  'عدد مرات التجديد', toNum],
    ['usage',             'الاستهلاك', (v) => v === ':' ? '' : v],
    ['limitExceeded',     'تجاوز الحد', yesNo],
    ['mobileNumber',      'رقم الجوال'],
    ['pkgId',             'كود الحزمة'],
    ['firstTrial1StDate', 'firstTrial1StDate', fmtDate]
  ];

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
    if (id === 'renew') return v === true || v === 1 || /^(true|yes|1|نعم)$/i.test(String(v)) ? 'نعم' : 'لا';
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

  // ===== كاتب xlsx بسيط (zip مضغوط بـ deflate المدمج في المتصفح) =====
  const CRC_T = (() => { const t = []; for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  const crc32 = (b) => { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = CRC_T[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };

  // ضغط deflate خام (طريقة 8 في zip). بدونه يصل ملف 13 ألف مستخدم إلى ~20MB بدل ~2MB.
  async function deflate(bytes) {
    if (typeof CompressionStream === 'undefined') return null;   // متصفح قديم: نخزّن بلا ضغط
    const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate-raw'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }

  async function zip(files) {   // files: {name: string}
    const enc = new TextEncoder(), chunks = [], central = [];
    let offset = 0;
    const u16 = (n) => [n & 255, (n >> 8) & 255];
    const u32 = (n) => [n & 255, (n >> 8) & 255, (n >> 16) & 255, (n >>> 24) & 255];
    for (const [name, content] of Object.entries(files)) {
      const nb = enc.encode(name), data = enc.encode(content), crc = crc32(data);
      const packed = await deflate(data), method = packed ? 8 : 0, body = packed || data;
      const sizes = [...u32(crc), ...u32(body.length), ...u32(data.length), ...u16(nb.length)];
      const head = new Uint8Array([0x50, 0x4b, 3, 4, 20, 0, 0, 8, method, 0, 0, 0, 0x21, 0, ...sizes, 0, 0]);
      chunks.push(head, nb, body);
      // سجل الدليل المركزي 46 بايت: بعد طول الاسم 12 صفراً (طول الإضافات، التعليق، رقم القرص، الخصائص الداخلية 2، الخارجية 4)
      central.push(new Uint8Array([0x50, 0x4b, 1, 2, 20, 0, 20, 0, 0, 8, method, 0, 0, 0, 0x21, 0, ...sizes, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, ...u32(offset)]), nb);
      offset += head.length + nb.length + body.length;
    }
    const cdSize = central.reduce((s, c) => s + c.length, 0), n = Object.keys(files).length;
    const end = new Uint8Array([0x50, 0x4b, 5, 6, 0, 0, 0, 0, ...u16(n), ...u16(n), ...u32(cdSize), ...u32(offset), 0, 0]);
    return new Blob([...chunks, ...central, end], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  }

  function buildXlsx(labels, ids, rows, sheetName = 'الطلبات') {
    const X = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const colName = (i) => (i >= 26 ? colName(Math.floor(i / 26) - 1) : '') + String.fromCharCode(65 + (i % 26));   // A..Z, AA..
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
    const styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Arial"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Arial"/></font></fonts><fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF76BC21"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFF1F8E8"/></patternFill></fill></fills><borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left style="thin"><color rgb="FFC8C8C8"/></left><right style="thin"><color rgb="FFC8C8C8"/></right><top style="thin"><color rgb="FFC8C8C8"/></top><bottom style="thin"><color rgb="FFC8C8C8"/></bottom><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="4"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf><xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf><xf numFmtId="0" fontId="0" fillId="3" borderId="1" xfId="0" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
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
    checkBlocked();
    const res = await fetch(PKG_API, { headers, credentials: 'include' });
    if (!res.ok) throw new Error('packages ' + res.status);
    pkgListCache = extractRows(await readJson(res)).map((r) => flatten(r));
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
    if (d.type === 'AUTH') { authToken = d.value; updateAuth(); }
    if (d.type === 'API') {
      const path = String(d.url).split('?')[0].split('/').pop();
      if (!seenEndpoints.has(path)) { seenEndpoints.add(path); console.log('[jom] API endpoint:', path); }
      if (path === 'getPackagesWifiList') { pkgListCache = extractRows(d.data).map((r) => flatten(r)); fillPkgOptions(); }
    }
    if (d.type === 'ORDERS_REQ') learnStatusFromSiteSearch(d.url);
  });

  // التوكن: يحفظه الموقع في localStorage باسم token (والإضافة تشارك الصفحة نفس التخزين)،
  // وإن لم يوجد نستعمل آخر ترويسة authorization التقطها inject.js
  function bearer() {
    let t = null;
    try { t = localStorage.getItem('token'); } catch (e) {}
    return t ? 'Bearer ' + t : authToken;
  }
  function apiHeaders() {
    const h = { accept: 'application/json, text/plain, */*' };
    const b = bearer();
    if (b) h.authorization = b;
    return h;
  }
  const NOT_AUTHED = 'غير مصرّح: الجلسة منتهية أو لم تسجّل الدخول. سجّل الدخول في الموقع ثم أعد المحاولة.';

  // قائمة الحزم في فلتر المستخدمين (packageId -> packageName كما في قائمة الموقع)
  function fillPkgOptions() {
    if (!ui || !pkgListCache) return;
    const sel = $('jom-u-pkg'), prev = sel.value;
    sel.innerHTML = '<option value="">الكل</option>';
    pkgListCache.filter((p) => p.packageId != null).forEach((p) => {
      const o = document.createElement('option');
      o.value = String(p.packageId);
      o.textContent = cleanText(p.packageName) || p.packageId;
      sel.appendChild(o);
    });
    sel.value = [...sel.options].some((o) => o.value === prev) ? prev : '';
  }
  let pkgLoading = null;
  function ensurePackages() {
    if (pkgListCache || pkgLoading || !bearer()) return;
    pkgLoading = getPackageList(apiHeaders()).then(fillPkgOptions).catch(() => {}).finally(() => { pkgLoading = null; });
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

  function saveBlob(name, blob) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  const saveFile = (name, text, type) => saveBlob(name, new Blob([text], { type }));

  async function downloadOrders(fmt) {
    const msg = $('jom-api-msg');
    const from = $('jom-from').value;
    const to = $('jom-to').value;
    let status = $('jom-status').value;
    if (status === '__other') status = $('jom-status-other').value.trim();
    if (status.startsWith('?')) {
      msg.textContent = 'قيمة هذه الحالة غير معروفة بعد: اخترها في قائمة الموقع واضغط «ابحث» مرة واحدة لتتعلمها الإضافة.';
      return;
    }
    if (!from || !to) { msg.textContent = 'حدد التاريخين.'; return; }
    const url = `${API}?from=${encodeURIComponent(dmy(from))}&to=${encodeURIComponent(dmy(to))}` +
      (status ? `&status=${encodeURIComponent(status)}` : '');
    const headers = apiHeaders();
    msg.textContent = 'جارٍ التنزيل...';
    try {
      checkBlocked();
      const res = await fetch(url, { headers, credentials: 'include' });
      if (res.status === 401 || res.status === 403) { msg.textContent = NOT_AUTHED; return; }
      if (!res.ok) { msg.textContent = 'خطأ من الخادم: ' + res.status; return; }
      const data = await readJson(res);
      const name = `orders-${from}_${to}${status ? '-' + status : ''}`;
      await finishExport({ data, fmt, name, msg, headers, spec: COLUMN_SPEC, order: ASSIGN_ORDER, sheet: 'الطلبات' });
    } catch (err) {
      msg.textContent = err.jom ? err.message : 'فشل الطلب: ' + err.message;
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
    saveBlob(name + '.xlsx', await buildXlsx(labels, ids, table2d, sheet));
    msg.textContent = `تم تنزيل ${rows.length} صف.${pkgNote} الأعمدة: ${cols.join(', ')}`;
  }

  // ===== تبويب المستخدمين: نفس بحث تبويب «المستخدمين» في الموقع، تنفّذه الإضافة بنفسها =====
  const USAGE_API = 'https://esales.jawwal.ps/PaltelJawwalSalesAPIProxy/getUsageReport';
  const HANDSHAKE_API = 'https://esales.jawwal.ps/PaltelJawwalSalesAPIProxy/handShakingApi';

  // عبارة سر التشفير: يجلبها الموقع عند كل تحميل من handShakingApi (القيمة بين أول وآخر «_» في data)
  // ويحفظها في sessionStorage مرمّزة base64 مرتين. القيمة ثابتة، فإن لم نجدها نجلبها بنفس الطريقة.
  async function getPassphrase() {
    let code = null;
    try { code = sessionStorage.getItem('encryptoCode'); } catch (e) {}
    if (!code) {
      checkBlocked();
      const d = await fetch(HANDSHAKE_API, { credentials: 'include' }).then(readJson).then((j) => j && j.data);
      if (typeof d === 'string') code = d.substring(d.indexOf('_') + 1, d.lastIndexOf('_'));
    }
    return code ? atob(atob(code)) : '';
  }

  // ترميز Angular لقيم الرابط (HttpUrlEncodingCodec): يُبقي @ : $ , ; + = ? / بلا ترميز.
  // نكرّره حرفياً حتى تصل القيم المشفّرة (base64) للخادم تماماً كما يرسلها الموقع.
  const NG_KEEP = { 40: '@', '3A': ':', 24: '$', '2C': ',', '3B': ';', '2B': '+', '3D': '=', '3F': '?', '2F': '/' };
  const ngEncode = (v) => encodeURIComponent(v).replace(/%(\d[a-f0-9])/gi, (s, h) => NG_KEEP[h] ?? s);

  // خطأ برسالة جاهزة للعرض كما هي في اللوحة
  const fail = (m) => Object.assign(new Error(m), { jom: true });

  // ===== نظام حماية الموقع (WAF) =====
  // إن اعتبر نظام الحماية طلباً مريباً يرد بصفحة HTML: «The requested URL was rejected... support ID».
  // عندها نتوقف فوراً ولا ترسل الإضافة أي طلب للموقع مدة BLOCK_PAUSE، لأن تكرار الطلبات أثناء الحظر يطيله.
  const BLOCK_KEY = 'jom_block_until';
  const BLOCK_PAUSE = 30 * 60e3;
  let blockedUntil = 0;
  chrome.storage.local.get(BLOCK_KEY, (d) => { blockedUntil = d[BLOCK_KEY] || 0; });
  function checkBlocked() {
    const left = blockedUntil - Date.now();
    if (left > 0) throw fail(`الإضافة متوقفة مؤقتاً لأن نظام حماية الموقع رفض طلباً. حاول بعد ${Math.ceil(left / 60e3)} دقيقة.`);
  }
  // كل ردود الـ API تمر من هنا بدل res.json()
  async function readJson(res) {
    const text = await res.text();
    if (/requested URL was rejected/i.test(text)) {
      blockedUntil = Date.now() + BLOCK_PAUSE;
      chrome.storage.local.set({ [BLOCK_KEY]: blockedUntil });
      const id = (text.match(/support ID is:?\s*(\d+)/i) || [])[1];
      throw fail(`رفض نظام حماية الموقع الطلب${id ? ` (رقم الدعم ${id})` : ''}. أوقفتُ طلبات الإضافة ${BLOCK_PAUSE / 60e3} دقيقة، فلا تُعِد المحاولة قبلها.`);
    }
    if (/^\s*</.test(text)) throw fail('رد غير متوقع من الموقع (صفحة بدل بيانات). أعد تحميل الصفحة وتأكد من تسجيل الدخول.');
    return JSON.parse(text);
  }

  // طلب واحد لـ getUsageReport بنفس معاملات الموقع وترتيبها؛ كل قيمة مشفّرة، والفلتر الفارغ لا يُرسل
  async function fetchUsage(pass, f) {
    checkBlocked();
    const qs = [];
    for (const k of ['status', 'user_id', 'delivered', 'pkg_id']) {
      if (f[k]) qs.push(k + '=' + ngEncode(await jomCrypto.aesEncrypt(f[k], pass)));
    }
    const res = await fetch(USAGE_API + (qs.length ? '?' + qs.join('&') : ''), {
      method: 'POST',
      credentials: 'include',
      headers: Object.assign(apiHeaders(), { 'content-type': 'application/json' }),
      body: JSON.stringify({ value: 'value' })
    });
    if (res.status === 401 || res.status === 403) throw fail(NOT_AUTHED);
    if (!res.ok) throw fail('خطأ من الخادم: ' + res.status);
    const data = await readJson(res);
    if (data && data.status && data.status !== 'Success') throw fail('رد الخادم: ' + (data.msg || data.message || data.status));
    return Array.isArray(data && data.data) ? data.data : extractRows(data);
  }

  function usersXlsx(rows) {
    rows = rows.map((r) => flatten(r));
    const keys = [...new Set(rows.flatMap(Object.keys))];
    const cols = USER_COLS.filter(([k]) => keys.includes(k))
      .concat(keys.filter((k) => !USER_COLS.some(([c]) => c === k)).map((k) => [k, k]));
    const table = rows.map((r) => cols.map(([k, , fmt]) => (fmt ? fmt(r[k]) : r[k]) ?? ''));
    return buildXlsx(cols.map((c) => c[1]), null, table, 'المستخدمين');
  }

  async function downloadUsers(fmt) {
    const msg = $('jom-users-msg');
    msg.textContent = 'جارٍ البحث...';
    try {
      const pass = await getPassphrase();
      if (!pass) throw fail('تعذّر الحصول على مفتاح التشفير من الموقع. حدّث الصفحة ثم أعد المحاولة.');
      const base = { user_id: $('jom-u-name').value.trim(), delivered: $('jom-u-sold').value, pkg_id: $('jom-u-pkg').value };
      // الخادم لا يعيد شيئاً عندما تكون كل الفلاتر فارغة، لذلك «الكل» في الحالة يعني:
      // نطلب «فعال» و«غير فعال» معاً وندمج النتيجتين
      const status = $('jom-u-status').value;
      const statuses = status ? [status] : Object.keys(USER_STATUS_AR);
      const lists = await Promise.all(statuses.map((s) => fetchUsage(pass, Object.assign({ status: s }, base))));
      const rows = lists.flat();
      if (!rows.length) { msg.textContent = 'لا يوجد نتائج لعملية البحث.'; return; }
      const name = `users-${localIso(new Date())}${status ? '-' + status : ''}`;
      if (fmt === 'json') saveFile(name + '.json', JSON.stringify({ status: 'Success', data: rows }, null, 2), 'application/json');
      else saveBlob(name + '.xlsx', await usersXlsx(rows));
      const count = (f) => rows.filter((r) => r && f(r)).length;
      msg.textContent = `تم تنزيل ${rows.length} مستخدم · غير مباع: ${count((r) => r.delivered === 'N')}` +
        ` · متصل الآن: ${count((r) => r.isOnline === 'Y')}`;
    } catch (err) {
      msg.textContent = err.jom ? err.message : 'فشل الطلب: ' + err.message;
    }
  }

  // ===== تبويب الملفات المصدّرة: كلمات مرور المستخدمين من ملفات «الملفات التي تم تصديرها» =====
  // الموقع يحفظ كل عملية «تصدير المستخدمين» كملف Excel (Apache POI) في ورقة Users، وفيه لكل مستخدم
  // صف عناوين «Username | Password | Package» يليه صف قيمه. نقرأ هذه الملفات بطلبين للقراءة فقط:
  // قائمة الملفات، ثم محتوى كل ملف حسب رقمه، كما يفعل الموقع عند الضغط على أيقونة التحميل.
  const ATTS_API = 'https://esales.jawwal.ps/PaltelJawwalSalesAPIProxy/getAttachmentsForExportedUser';
  const ATT_BIN_API = 'https://esales.jawwal.ps/PaltelJawwalSalesAPIProxy/getAttachmentBinaryById';

  async function getJson(url) {
    checkBlocked();
    const res = await fetch(url, { headers: apiHeaders(), credentials: 'include' });
    if (res.status === 401 || res.status === 403) throw fail(NOT_AUTHED);
    if (!res.ok) throw fail('خطأ من الخادم: ' + res.status);
    return readJson(res);
  }

  // --- قراءة xlsx: فك zip (deflate المدمج في المتصفح) ثم قراءة XML الورقة الأولى ---
  async function inflate(bytes) {
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }

  async function readZip(bytes, want) {   // يعيد {اسم: بايتات} للملفات التي يقبلها want فقط
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let e = bytes.length - 22;
    while (e >= 0 && dv.getUint32(e, true) !== 0x06054b50) e--;   // سجل نهاية الدليل المركزي
    if (e < 0) throw fail('الملف ليس ملف Excel صالحاً (xlsx).');
    const dec = new TextDecoder(), out = {};
    let p = dv.getUint32(e + 16, true);
    for (let k = dv.getUint16(e + 10, true); k > 0 && dv.getUint32(p, true) === 0x02014b50; k--) {
      const method = dv.getUint16(p + 10, true), size = dv.getUint32(p + 20, true), off = dv.getUint32(p + 42, true);
      const nl = dv.getUint16(p + 28, true);
      const name = dec.decode(bytes.subarray(p + 46, p + 46 + nl)).replace(/^\//, '');
      p += 46 + nl + dv.getUint16(p + 30, true) + dv.getUint16(p + 32, true);
      if (!want(name)) continue;
      const start = off + 30 + dv.getUint16(off + 26, true) + dv.getUint16(off + 28, true);
      const raw = bytes.subarray(start, start + size);
      if (method === 8) out[name] = await inflate(raw);
      else if (method === 0) out[name] = raw;
    }
    return out;
  }

  // صفوف الورقة الأولى كمصفوفات نصوص، مع احترام مواقع الأعمدة والصفوف الفارغة
  async function readXlsx(bytes) {
    const files = await readZip(bytes, (n) => /^xl\/(workbook\.xml|_rels\/workbook\.xml\.rels|sharedStrings\.xml|worksheets\/[^/]+\.xml)$/i.test(n));
    const xml = (n) => files[n] && new DOMParser().parseFromString(new TextDecoder().decode(files[n]), 'application/xml');
    const tags = (node, t) => [...node.getElementsByTagNameNS('*', t)];
    let path = null;
    const wb = xml('xl/workbook.xml'), rels = xml('xl/_rels/workbook.xml.rels');
    const first = wb && tags(wb, 'sheet')[0];
    if (first && rels) {
      const rid = first.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id') || first.getAttribute('r:id');
      const rel = tags(rels, 'Relationship').find((r) => r.getAttribute('Id') === rid);
      const t = rel && rel.getAttribute('Target');
      if (t) path = t.startsWith('/') ? t.slice(1) : 'xl/' + t;
    }
    if (!files[path]) path = Object.keys(files).filter((n) => /^xl\/worksheets\//i.test(n)).sort()[0];
    if (!path) throw fail('لم أجد ورقة بيانات داخل ملف Excel.');
    const ssDoc = xml('xl/sharedStrings.xml');
    const text = (node) => tags(node, 't').filter((t) => t.parentNode.localName !== 'rPh').map((t) => t.textContent).join('');
    const ss = ssDoc ? tags(ssDoc, 'si').map(text) : [];
    const colIdx = (ref) => [...ref.replace(/\d+$/, '').toUpperCase()].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;
    const rows = [];
    for (const row of tags(xml(path), 'row')) {
      const arr = [];
      let next = 0;
      for (const c of tags(row, 'c')) {
        const ref = c.getAttribute('r'), ci = ref ? colIdx(ref) : next;
        next = ci + 1;
        const t = c.getAttribute('t'), v = tags(c, 'v')[0], vt = v ? v.textContent : '';
        arr[ci] = t === 's' ? (ss[+vt] ?? '') : t === 'inlineStr' ? text(c) : t === 'b' ? (vt === '1' ? 'TRUE' : 'FALSE') : vt;
      }
      const r = row.getAttribute('r');
      rows[r ? +r - 1 : rows.length] = Array.from(arr, (x) => x ?? '');
    }
    return Array.from(rows, (r) => r || []);
  }

  function readCsv(text) {
    text = text.replace(/^﻿/, '');
    const head = text.split(/\r?\n/, 1)[0];
    const delim = [',', ';', '\t'].sort((a, b) => head.split(b).length - head.split(a).length)[0];
    const rows = [];
    let row = [], cell = '', q = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (q) {
        if (ch !== '"') cell += ch;
        else if (text[i + 1] === '"') { cell += '"'; i++; }
        else q = false;
      } else if (ch === '"') q = true;
      else if (ch === delim) { row.push(cell); cell = ''; }
      else if (ch === '\n' || ch === '\r') {
        if (ch === '\r' && text[i + 1] === '\n') i++;
        row.push(cell); rows.push(row); row = []; cell = '';
      } else cell += ch;
    }
    if (cell || row.length) { row.push(cell); rows.push(row); }
    return rows;
  }

  // اسم المستخدم كنص موحّد: Excel قد يخزّن الأرقام الطويلة كرقم أو بصيغة علمية (1.23456789012E+11)
  const normUser = (v) => {
    let s = String(v ?? '').replace(/[​-‍﻿]/g, '').trim();
    if (/^\d+(\.\d+)?E\+?\d+$/i.test(s)) s = String(Number(s));
    return s.replace(/^(\d+)\.0+$/, '$1');
  };
  const normHead = (v) => String(v ?? '').replace(/[إأآ]/g, 'ا').replace(/\s+/g, ' ').trim().toLowerCase();
  const USER_HEAD = /^(اسم المستخدم|المستخدم|user ?name|username|user_?id)$/;
  const DATE_HEAD = /^(تاريخ انشاء المستخدم|تاريخ الانشاء|created ?date|createddate)$/;

  // يحوّل التاريخ إلى Date بالتوقيت المحلي. الصيغ: 15/12/2026 10:00:00، 2026-12-15 10:00:00.0،
  // رقم تسلسلي من Excel، أو طابع زمني بالميلي ثانية (كما يرسل الخادم تواريخ الملفات أحياناً)
  function parseDate(v) {
    if (v === null || v === undefined || v === '') return null;
    const s = String(v).trim();
    if (/^\d+(\.\d+)?$/.test(s)) {
      const n = Number(s);
      if (n > 1e11) return new Date(n);
      if (n > 20000 && n < 80000) { const d = new Date(Math.round((n - 25569) * 864e5)); return new Date(d.getTime() + d.getTimezoneOffset() * 6e4); }
      return null;
    }
    let m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
    if (m) return new Date(+m[3], m[2] - 1, +m[1], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0));
    m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
    if (m && !/[zZ]|[+-]\d{2}:?\d{2}$/.test(s)) return new Date(+m[1], m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0));
    const t = Date.parse(s);
    return isNaN(t) ? null : new Date(t);
  }
  const fmtDT = (d) => {
    const p = (n) => String(n).padStart(2, '0');
    return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
  };

  // الملف المرفوع -> عناوينه وصفوفه، مع عمود اسم المستخدم وتاريخ الإنشاء لكل صف
  async function readUpload(file) {
    const lower = file.name.toLowerCase();
    let table;
    if (lower.endsWith('.json')) {
      const j = JSON.parse(await file.text());
      const list = (Array.isArray(j) ? j : extractRows(j)).map((r) => flatten(r));
      const keys = [...new Set(list.flatMap(Object.keys))];
      table = [keys, ...list.map((r) => keys.map((k) => r[k] ?? ''))];
    } else if (lower.endsWith('.csv') || lower.endsWith('.txt')) {
      table = readCsv(await file.text());
    } else {
      table = await readXlsx(new Uint8Array(await file.arrayBuffer()));
    }
    table = table.map((r) => r.map((v) => (v === null || v === undefined ? '' : String(v))))
      .filter((r) => r.some((v) => v.trim()));
    if (!table.length) throw fail('الملف فارغ.');
    // صف العناوين: أول صف (من أول 10) فيه «إسم المستخدم». بدونه نعتبر الملف بلا عناوين.
    let h = table.slice(0, 10).findIndex((r) => r.some((v) => USER_HEAD.test(normHead(v))));
    let headers, userCol, dateCol;
    if (h >= 0) {
      headers = table[h];
      userCol = headers.findIndex((v) => USER_HEAD.test(normHead(v)));
      dateCol = headers.findIndex((v) => DATE_HEAD.test(normHead(v)));
    } else {
      // بلا عناوين: عمود اسم المستخدم هو الذي تغلب عليه الأرقام الطويلة
      const width = Math.max(...table.map((r) => r.length));
      const score = (i) => table.filter((r) => /^\d{6,}$/.test(normUser(r[i]))).length;
      userCol = [...Array(width).keys()].sort((a, b) => score(b) - score(a))[0];
      dateCol = -1;
      headers = [...Array(width).keys()].map((i) => (i === userCol ? 'إسم المستخدم' : 'عمود ' + (i + 1)));
    }
    const rows = table.slice(h + 1).map((cells) => {
      const created = dateCol >= 0 ? parseDate(cells[dateCol]) : null;
      return {
        // تاريخ Excel الحقيقي يُقرأ رقماً تسلسلياً (46297.375): نعيده في النتيجة بصيغة مقروءة
        cells: headers.map((_, i) => (i === dateCol && created && /^\d+(\.\d+)?$/.test(cells[i]) ? fmtDT(created) : cells[i] ?? '')),
        user: normUser(cells[userCol]),
        created
      };
    });
    return { headers, rows };
  }

  // مستخدمو ملف مصدّر: كل صف بعد صف عناوين فيه Username و Password
  function usersInExport(rows) {
    const map = new Map();
    let uc = -1, pc = -1, kc = -1;
    for (const r of rows) {
      const low = r.map(normHead);
      const u = low.findIndex((v) => /^(user ?name|اسم المستخدم)$/.test(v));
      const p = low.findIndex((v) => /^(password|كلمة (المرور|السر))$/.test(v));
      if (u >= 0 && p >= 0) { uc = u; pc = p; kc = low.findIndex((v) => /^(package|الحزمة|اسم الحزمة)$/.test(v)); continue; }
      const user = uc >= 0 ? normUser(r[uc]) : '';
      if (user) map.set(user, { password: String(r[pc] ?? '').trim(), pkg: kc >= 0 ? cleanText(String(r[kc] ?? '')) : '' });
    }
    return map;
  }

  // محتوى الملف يصل كمصفوفة بايتات (byte[] من Java، قد تكون سالبة) أو كنص base64
  function toBytes(bin) {
    if (Array.isArray(bin)) return Uint8Array.from(bin, (b) => b & 255);
    if (typeof bin === 'string' && bin) {
      const s = atob(bin), u = new Uint8Array(s.length);
      for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
      return u;
    }
    return null;
  }

  // الملفات المصدّرة لا تتغيّر بعد إنشائها. نحفظ عنها شيئين:
  // - في الذاكرة فقط: كلمات المرور التي قرأناها (تزول بإغلاق الصفحة أو تحديثها، ولا تُخزَّن أبداً).
  // - في تخزين الإضافة: فهرس بلا كلمات مرور: أي الملفات قُرئت، وفي أي ملف يوجد كل مستخدم.
  //   بفضله لا يُنزَّل في البحث التالي إلا ملفات المستخدمين المطلوبين والملفات التي لم تُقرأ بعد.
  // التنزيل ملف واحد في كل مرة مع مهلة بينها، وبحدّ أقصى لكل بحث: نظام حماية الموقع يحظر الجلسة
  // عند تنزيل ملفات كثيرة متتابعة بسرعة.
  // كلاهما خاص بالحساب المسجّل: لكل حساب ملفاته المصدّرة، فلا يُخلط فهرس حساب بآخر.
  const exportCache = new Map();   // رقم الملف -> Map(اسم المستخدم -> {password, pkg}) أو 'pdf' أو 'bad'
  let cacheAccount = null;         // الحساب الذي تخصّه exportCache الآن
  const IDX_KEY = 'jom_export_index';   // + ':' + بصمة الحساب
  chrome.storage.local.remove(IDX_KEY);  // فهرس مشترك من نسخة تجريبية سابقة لا يُعرف حسابه
  const MAX_FILES = 20;            // أقصى عدد ملفات يُنزَّل في البحث الواحد
  const FILE_PAUSE = 2000;         // مهلة بين تنزيل ملف والذي يليه (ميلي ثانية)
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const loadIndex = (acct) => new Promise((ok) => chrome.storage.local.get(IDX_KEY + ':' + acct, (d) => ok(Object.assign({ files: {}, users: {} }, d[IDX_KEY + ':' + acct]))));
  const saveIndex = (acct, idx) => { if (acct) chrome.storage.local.set({ [IDX_KEY + ':' + acct]: idx }); };

  // الحساب المسجّل: يحفظ الموقع معرّفه في localStorage عند الدخول (userId، وفي بعض المسارات username).
  // نخزّن بصمة SHA-256 للمعرّف لا المعرّف نفسه. بلا معرّف: لا فهرس دائم (الذاكرة فقط).
  async function accountKey() {
    let id = '';
    try { id = localStorage.getItem('userId') || localStorage.getItem('username') || localStorage.getItem('userName') || ''; } catch (e) {}
    id = String(id).trim();
    if (!id) return null;
    const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('jom-account:' + id));
    return [...new Uint8Array(h).slice(0, 8)].map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  let filesBusy = false;

  async function findPasswords() {
    const msg = $('jom-f-msg'), btn = $('jom-f-run'), file = $('jom-f-file').files[0];
    if (filesBusy) return;
    if (!file) { msg.textContent = 'اختر ملف المستخدمين أولاً.'; return; }
    filesBusy = true;
    btn.disabled = true;
    try {
      checkBlocked();
      msg.textContent = 'جارٍ قراءة الملف...';
      const up = await readUpload(file);
      const wanted = new Map();   // اسم المستخدم -> تاريخ إنشائه (ms) أو null
      up.rows.forEach((r) => { if (r.user && !wanted.has(r.user)) wanted.set(r.user, r.created ? r.created.getTime() : null); });
      if (!wanted.size) throw fail('لم أجد أسماء مستخدمين في الملف. تأكد أن فيه عمود «إسم المستخدم».');

      msg.textContent = 'جارٍ جلب قائمة الملفات المصدّرة...';
      const list = await getJson(ATTS_API);
      const atts = (Array.isArray(list && list.attachments) ? list.attachments : extractRows(list))
        .map((a) => ({ id: a.ATTACHMENT_ID ?? a.attachmentId, name: a.ATTACHMENT_NAME ?? a.attachmentName ?? '', date: parseDate(a.CREATION_DATE ?? a.creationDate), count: Number(a.USERSCOUNT ?? a.usersCount) || 0 }))
        .filter((a) => a.id !== null && a.id !== undefined);
      if (!atts.length) throw fail('لا توجد ملفات مصدّرة في حسابك.');
      const byId = new Map(atts.map((a) => [String(a.id), a]));
      const acct = await accountKey();
      if (acct !== cacheAccount) { exportCache.clear(); cacheAccount = acct; }   // تبدّل الحساب دون تحديث الصفحة
      const idx = acct ? await loadIndex(acct) : { files: {}, users: {} };

      const found = new Map();
      const take = (att, users) => {
        for (const [u, info] of users) {
          if (!wanted.has(u)) continue;
          const prev = found.get(u), hit = Object.assign({ file: att.name, date: att.date }, info);
          // إن ظهر المستخدم في ملفين نعتمد الأحدث تصديراً
          if (!prev || (att.date && prev.date && att.date > prev.date)) found.set(u, hit);
        }
      };
      // 1) ما قرأناه في هذه الصفحة سابقاً: بلا أي طلب
      atts.forEach((a) => { const c = exportCache.get(String(a.id)); if (c instanceof Map) take(a, c); });

      // 2) ملفات نعرف من الفهرس أن فيها مستخدمين مطلوبين (لا بد من تنزيلها لقراءة كلمات المرور)
      const known = new Set();
      for (const u of wanted.keys()) {
        const id = idx.users[u];
        if (!found.has(u) && id !== undefined && byId.has(String(id)) && !exportCache.has(String(id))) known.add(String(id));
      }
      // 3) ملفات لم تُقرأ قط، للمستخدمين الذين لا نعرف ملفاتهم. نبدأ بالأقرب لتواريخ إنشائهم
      //    (غالباً يُصدَّر المستخدم بعد إنشائه بقليل)، لكنها كلها تُقرأ مع تكرار البحث.
      const unknownUsers = () => [...wanted.keys()].filter((u) => !found.has(u) && idx.users[u] === undefined);
      const unscanned = () => atts.filter((a) => !idx.files[String(a.id)] && !exportCache.has(String(a.id)));
      const pending = unknownUsers().map((u) => wanted.get(u));
      const near = (a) => (a.date ? pending.filter((c) => c && a.date >= c - 864e5 && a.date <= c + 30 * 864e5).length : 0);
      const scan = pending.length
        ? unscanned().map((a) => ({ a, s: near(a) })).sort((x, y) => y.s - x.s || (y.a.date || 0) - (x.a.date || 0)).map((x) => x.a)
        : [];
      const plan = [...known].map((id) => byId.get(id)).concat(scan.filter((a) => !known.has(String(a.id)))).slice(0, MAX_FILES);

      let done = 0, stopped = null;
      for (const att of plan) {
        const key = String(att.id);
        // ملف من الجزء 3 لم يعد له داعٍ إن وُجد كل المستخدمين المجهولين
        if (!known.has(key) && !unknownUsers().length) break;
        if (done) await sleep(FILE_PAUSE);
        msg.textContent = `جارٍ قراءة الملفات المصدّرة (ملف كل ${FILE_PAUSE / 1000} ثانية): ${done + 1} من ${plan.length} · وُجد ${found.size} من ${wanted.size}`;
        let users;
        try {
          const body = await getJson(ATT_BIN_API + '?attachmentId=' + encodeURIComponent(att.id));
          const bytes = toBytes(body && body.attachmentBinary);
          if (!bytes || !bytes.length) users = 'bad';
          else if (bytes[0] === 0x25 && bytes[1] === 0x50) users = 'pdf';   // %PDF
          else {
            try { users = usersInExport(await readXlsx(bytes)); } catch (e) { users = 'bad'; }
            if (users instanceof Map && !users.size) users = 'bad';
          }
        } catch (err) {
          // أي رد غير طبيعي من الخادم (رفض الحماية، انتهاء الجلسة، خطأ) يوقف البحث فوراً بلا إعادة محاولة
          stopped = err;
          break;
        } finally {
          done++;
        }
        exportCache.set(key, users);
        idx.files[key] = { d: att.date ? att.date.getTime() : null, n: users instanceof Map ? users.size : 0, t: users instanceof Map ? 'x' : users };
        if (users instanceof Map) {
          take(att, users);
          for (const u of users.keys()) {
            const prev = idx.files[String(idx.users[u])];
            if (!prev || !prev.d || (att.date && att.date.getTime() >= prev.d)) idx.users[u] = key;
          }
        }
        saveIndex(acct, idx);
      }
      if (stopped && !stopped.jom) throw stopped;

      // الملخص
      const listedIds = atts.map((a) => String(a.id));
      const readIds = listedIds.filter((id) => idx.files[id]);
      const count = (t) => readIds.filter((id) => idx.files[id].t === t).length;
      const listed = atts.reduce((s, a) => s + a.count, 0);
      const missing = [...wanted.keys()].filter((u) => !found.has(u));
      const left = unscanned().length;
      const lines = [];
      if (stopped) lines.push(stopped.message);
      if (!acct) lines.push('تعذّر تحديد الحساب المسجّل، فلن تتذكّر الإضافة الملفات المقروءة بعد تحديث الصفحة.');
      lines.push(`وُجدت كلمة المرور لـ ${found.size} من ${wanted.size} مستخدم.`);
      lines.push(`في حسابك ${atts.length} ملف مصدّر` + (listed ? ` فيها ${listed} مستخدم` : '') +
        ` · قُرئ منها حتى الآن ${readIds.length} · نُزِّل في هذا البحث ${done}.`);
      if (missing.length && left && unknownUsers().length) {
        lines.push(stopped ? `بقي ${left} ملف لم يُقرأ بعد.` : `بقي ${left} ملف لم يُقرأ بعد. أعد البحث بعد دقائق لإكمالها (${MAX_FILES} ملفاً على الأكثر في كل بحث، حتى لا يحظر الموقع الجلسة).`);
      } else if (missing.length) {
        lines.push(`لم يُعثر على ${missing.length} مستخدم في أي ملف مصدّر.`);
      }
      if (count('pdf')) lines.push(`${count('pdf')} ملف PDF لا يمكن قراءته.`);
      if (count('bad')) lines.push(`${count('bad')} ملف بشكل غير معروف لم أستطع قراءته.`);

      if (found.size) {
        // إن جاء تاريخ الإنشاء بعد التصدير فالحساب أُعيد إنشاؤه غالباً، وقد تكون كلمة المرور تغيّرت بعدها
        const stale = (r, f) => r.created && f.date && f.date < r.created;
        const anyStale = up.rows.some((r) => found.has(r.user) && stale(r, found.get(r.user)));
        const headers = up.headers.concat(['كلمة المرور', 'الملف المصدّر', 'تاريخ التصدير'], anyStale ? ['ملاحظة'] : []);
        const table = up.rows.map((r) => {
          const f = found.get(r.user);
          const cols = f ? [f.password, f.file, f.date ? fmtDT(f.date) : ''] : ['', r.user ? 'غير موجود في الملفات المصدّرة المقروءة' : '', ''];
          if (anyStale) cols.push(f && stale(r, f) ? 'صُدِّر قبل تاريخ الإنشاء: ربما أُعيد إنشاء الحساب وتغيّرت كلمة المرور' : '');
          return r.cells.concat(cols);
        });
        saveBlob(`passwords-${localIso(new Date())}.xlsx`, await buildXlsx(headers, null, table, 'كلمات المرور'));
      } else lines.push('لم يُنزَّل ملف نتيجة لأنه لا توجد نتائج.');
      msg.textContent = lines.join('\n');
    } catch (err) {
      msg.textContent = err.jom ? err.message : 'فشل: ' + err.message;
    } finally {
      filesBusy = false;
      btn.disabled = false;
    }
  }

  // ===== 2) التشغيل: تُبنى اللوحة مرة واحدة وتبقى بحالتها مهما تغيّرت صفحة الموقع =====
  function mount() {
    if (!host.isConnected) document.documentElement.appendChild(host);
  }

  chrome.storage.local.get(UI_KEY, (d) => {
    Object.assign(uiState, d[UI_KEY] || {});
    buildPanel();
    mount();
    // نراقب أبناء <html> المباشرين فقط (رخيص): إن أزال الموقع اللوحة نعيد نفس العنصر بقيمه كما هي
    new MutationObserver(mount).observe(document.documentElement, { childList: true });
  });
})();
