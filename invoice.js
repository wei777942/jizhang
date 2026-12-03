'use strict';

// Taiwan e-invoice QR parsing. Decoding uses vendored jsQR (Apache-2.0).

const InvoiceQR = (() => {
  const INV_PREFIX = /^[A-Za-z]{2}\d{8}/;

  function isValidISODate(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
    if (!m) return false;
    const year = Number(m[1]);
    const month = Number(m[2]);
    const day = Number(m[3]);
    const dt = new Date(Date.UTC(year, month - 1, day));
    return (
      dt.getUTCFullYear() === year &&
      dt.getUTCMonth() === month - 1 &&
      dt.getUTCDate() === day
    );
  }

  function parse(text) {
    if (!text) return null;
    const raw = String(text).trim();
    if (!INV_PREFIX.test(raw) || raw.length < 77) return null;

    const rocDate = raw.slice(10, 17);
    const totalHex = raw.slice(29, 37);
    if (!/^\d{7}$/.test(rocDate)) return null;
    if (!/^[0-9A-Fa-f]{8}$/.test(totalHex)) return null;

    const rocYear = Number(rocDate.slice(0, 3));
    const month = Number(rocDate.slice(3, 5));
    const day = Number(rocDate.slice(5, 7));
    const year = rocYear + 1911;
    if (rocYear < 1 || year > 2100) return null;

    const iso = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    if (!isValidISODate(iso)) return null;

    const amount = parseInt(totalHex, 16);
    if (!Number.isFinite(amount) || amount < 0) return null;

    return {
      invoiceNo: raw.slice(0, 10).toUpperCase(),
      date: iso,
      amount,
    };
  }

  function pickParsed(texts) {
    for (const text of texts) {
      const parsed = parse(text);
      if (parsed) return parsed;
    }
    return null;
  }

  async function loadSource(file) {
    if (typeof createImageBitmap === 'function') {
      try {
        return await createImageBitmap(file, { imageOrientation: 'from-image' });
      } catch {
        try {
          return await createImageBitmap(file);
        } catch {
          /* fall through to Image */
        }
      }
    }
    return await new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        URL.revokeObjectURL(url);
        resolve(img);
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error('無法讀取照片'));
      };
      img.src = url;
    });
  }

  function drawScaled(source, maxSide) {
    const sw = source.width;
    const sh = source.height;
    let w = sw;
    let h = sh;
    const longSide = Math.max(w, h);
    if (longSide > maxSide) {
      const scale = maxSide / longSide;
      w = Math.max(1, Math.round(w * scale));
      h = Math.max(1, Math.round(h * scale));
    }
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(source, 0, 0, w, h);
    return canvas;
  }

  function rotateClockwise(src) {
    const canvas = document.createElement('canvas');
    canvas.width = src.height;
    canvas.height = src.width;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.translate(canvas.width, 0);
    ctx.rotate(Math.PI / 2);
    ctx.drawImage(src, 0, 0);
    return canvas;
  }

  function decodeImageData(imageData) {
    if (typeof jsQR !== 'function') return null;
    try {
      const result = jsQR(imageData.data, imageData.width, imageData.height, {
        inversionAttempts: 'attemptBoth',
      });
      return result && result.data ? result.data : null;
    } catch {
      return null;
    }
  }

  function scanCanvas(canvas) {
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const w = canvas.width;
    const h = canvas.height;
    const texts = [];
    const seen = new Set();
    const ox = Math.floor(w * 0.08);
    const oy = Math.floor(h * 0.08);
    const left = Math.max(0, Math.floor(w * 0.45) - ox);
    const top = Math.max(0, Math.floor(h * 0.45) - oy);
    const boxes = [
      [0, 0, w, h],
      [0, 0, Math.min(w, Math.floor(w * 0.55) + ox), h],
      [left, 0, w - left, h],
      [0, 0, w, Math.min(h, Math.floor(h * 0.55) + oy)],
      [0, top, w, h - top],
    ];

    for (const [x, y, rw, rh] of boxes) {
      if (rw < 20 || rh < 20) continue;
      let data;
      try {
        data = ctx.getImageData(x, y, rw, rh);
      } catch {
        continue;
      }
      const text = decodeImageData(data);
      if (!text || seen.has(text)) continue;
      seen.add(text);
      texts.push(text);
      const parsed = parse(text);
      if (parsed) return { parsed, texts };
    }
    return { parsed: null, texts };
  }

  async function decodeFile(file) {
    const source = await loadSource(file);
    try {
      const texts = [];
      let canvas = drawScaled(source, 1800);
      for (let turn = 0; turn < 4; turn++) {
        if (turn > 0) canvas = rotateClockwise(canvas);
        const result = scanCanvas(canvas);
        for (const t of result.texts) {
          if (!texts.includes(t)) texts.push(t);
        }
        if (result.parsed) return result.parsed;
        const picked = pickParsed(texts);
        if (picked) return picked;
        if (turn === 0) {
          const smaller = scanCanvas(drawScaled(source, 1200));
          for (const t of smaller.texts) {
            if (!texts.includes(t)) texts.push(t);
          }
          if (smaller.parsed) return smaller.parsed;
          const pickedSmall = pickParsed(texts);
          if (pickedSmall) return pickedSmall;
        }
      }
      return pickParsed(texts);
    } finally {
      if (source && typeof source.close === 'function') source.close();
    }
  }

  return { parse, decodeFile };
})();
