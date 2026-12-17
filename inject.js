// يعمل داخل سياق الصفحة (MAIN world): يلتقط ترويسة authorization واستجابات الـ API الصغيرة
// (مثل قوائم الحالات) ويرسلها لسكربت الإضافة. يُحتفظ بنسخة مؤقتة لإعادة إرسالها عند الطلب،
// لأن الموقع يحمّل القوائم قبل أن يجهز سكربت الإضافة.
(() => {
  const buf = [];
  let lastAuth = '';
  const post = (m) => window.postMessage(Object.assign({ source: 'jom' }, m), location.origin);
  const isApi = (u) => String(u).includes('/PaltelJawwalSalesAPIProxy/');
  const isOrders = (u) => String(u).includes('getUserOrders');
  // البيانات الوحيدة التي تحتاجها اللوحة من استجابات الموقع. لا نمرّر غيرها، فبعضها كبير
  // وبعضها حساس (ملفات المستخدمين المصدّرة فيها كلمات المرور) وأي سكربت في الصفحة يسمع postMessage.
  const keepData = (u) => String(u).includes('getPackagesWifiList');

  const auth = (v) => { if (v) { lastAuth = v; post({ type: 'AUTH', value: v }); } };
  const api = (url, data) => {
    if (isOrders(url)) { post({ type: 'ORDERS_REQ', url: String(url) }); return; }   // نرسل الرابط فقط بدون البيانات
    if (!keepData(url)) return;
    const item = { type: 'API', url: String(url), data };
    buf.push(item); if (buf.length > 40) buf.shift();
    post(item);
  };

  window.addEventListener('message', (e) => {
    if (e.source === window && e.data && e.data.source === 'jom-content' && e.data.type === 'READY') {
      if (lastAuth) post({ type: 'AUTH', value: lastAuth });
      buf.forEach(post);
    }
  });

  const origFetch = window.fetch;
  window.fetch = function (input, init) {
    let url = '';
    try {
      url = typeof input === 'string' ? input : (input && input.url) || String(input);
      if (isApi(url)) auth(new Headers((init && init.headers) || (input && input.headers) || {}).get('authorization'));
    } catch (e) {}
    const p = origFetch.apply(this, arguments);
    if (isApi(url)) p.then((res) => res.clone().json().then((d) => api(url, d)).catch(() => {})).catch(() => {});
    return p;
  };

  const open = XMLHttpRequest.prototype.open;
  const setH = XMLHttpRequest.prototype.setRequestHeader;
  XMLHttpRequest.prototype.open = function (m, u) {
    this.__jomUrl = u;
    if (isApi(u)) this.addEventListener('load', () => {
      try {
        const d = this.responseType === 'json' ? this.response : JSON.parse(this.responseText);
        api(this.__jomUrl, d);
      } catch (e) {}
    });
    return open.apply(this, arguments);
  };
  XMLHttpRequest.prototype.setRequestHeader = function (k, v) {
    if (isApi(this.__jomUrl) && String(k).toLowerCase() === 'authorization') auth(v);
    return setH.apply(this, arguments);
  };
})();
