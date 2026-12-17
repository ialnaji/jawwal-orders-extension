// تشفير متوافق مع CryptoJS.AES.encrypt(نص, عبارة_سر) الذي يستخدمه الموقع لتشفير معاملات بعض الطلبات
// (مثل getUsageReport). الصيغة هي صيغة OpenSSL:
//   base64( "Salted__" + ملح عشوائي 8 بايت + نص مشفّر بـ AES-256-CBC مع حشو PKCS7 )
// والمفتاح (32 بايت) والـ IV (16 بايت) يُشتقان من عبارة السر والملح بـ EVP_BytesToKey باستخدام MD5.
// يُحمَّل قبل content.js في نفس السياق المعزول، فلا تراه صفحة الموقع.
var jomCrypto = (() => {
  'use strict';

  // MD5 (لا يوفّره WebCrypto، ونحتاجه لاشتقاق المفتاح فقط على مدخلات قصيرة)
  const K = new Uint32Array(64);
  for (let i = 0; i < 64; i++) K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 2 ** 32);
  const S = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21];

  function md5(msg) {
    const len = msg.length, blocks = ((len + 8) >>> 6) + 1, w = new Uint32Array(blocks * 16);
    for (let i = 0; i < len; i++) w[i >> 2] |= msg[i] << ((i % 4) * 8);
    w[len >> 2] |= 0x80 << ((len % 4) * 8);
    w[blocks * 16 - 2] = len * 8;
    let a0 = 0x67452301, b0 = 0xefcdab89, c0 = 0x98badcfe, d0 = 0x10325476;
    for (let o = 0; o < w.length; o += 16) {
      let a = a0, b = b0, c = c0, d = d0;
      for (let i = 0; i < 64; i++) {
        let f, g;
        if (i < 16) { f = (b & c) | (~b & d); g = i; }
        else if (i < 32) { f = (d & b) | (~d & c); g = (5 * i + 1) % 16; }
        else if (i < 48) { f = b ^ c ^ d; g = (3 * i + 5) % 16; }
        else { f = c ^ (b | ~d); g = (7 * i) % 16; }
        const x = (a + f + K[i] + w[o + g]) | 0, s = S[(i >> 4) * 4 + (i % 4)];
        a = d; d = c; c = b;
        b = (b + ((x << s) | (x >>> (32 - s)))) | 0;
      }
      a0 = (a0 + a) | 0; b0 = (b0 + b) | 0; c0 = (c0 + c) | 0; d0 = (d0 + d) | 0;
    }
    const out = new Uint8Array(16), v = new DataView(out.buffer);
    [a0, b0, c0, d0].forEach((x, i) => v.setUint32(i * 4, x, true));
    return out;
  }

  const concat = (...parts) => {
    const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
    let o = 0;
    parts.forEach((p) => { out.set(p, o); o += p.length; });
    return out;
  };
  const toB64 = (bytes) => btoa(String.fromCharCode(...bytes));

  // يعيد نفس ما يعيده CryptoJS.AES.encrypt(text, passphrase).toString()
  async function aesEncrypt(text, passphrase) {
    const enc = new TextEncoder(), pass = enc.encode(passphrase);
    const salt = crypto.getRandomValues(new Uint8Array(8));
    let derived = new Uint8Array(0), block = new Uint8Array(0);
    while (derived.length < 48) { block = md5(concat(block, pass, salt)); derived = concat(derived, block); }
    const key = await crypto.subtle.importKey('raw', derived.slice(0, 32), 'AES-CBC', false, ['encrypt']);
    const ct = await crypto.subtle.encrypt({ name: 'AES-CBC', iv: derived.slice(32, 48) }, key, enc.encode(String(text)));
    return toB64(concat(enc.encode('Salted__'), salt, new Uint8Array(ct)));
  }

  return { md5, aesEncrypt };
})();
