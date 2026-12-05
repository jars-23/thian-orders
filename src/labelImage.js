// Rótulo de entrega como imagen PNG (9 × 6 cm a 300 ppp) para «Imprimir y
// cortar» de Cricut. Se dibuja con Canvas, sin dependencias. Fuera del marco
// redondeado el fondo queda transparente para que el corte siga el contorno.

import { crc32 } from "./sheet";

export const LABEL_IMG_W_MM = 90;
export const LABEL_IMG_H_MM = 60;
const DPI = 300;
const S = DPI / 25.4; // píxeles por milímetro

const C = {
  wine: "#7A0E14",
  wineLight: "#8E1219",
  wineDark: "#6A0B10",
  gold: "#C9A04A",
  ink: "#1A0E0A",
  text: "#2B1A12",
  red: "#C0161E",
  field: "#F6F1EA",
};
const SANS = '"Segoe UI", Arial, Helvetica, sans-serif';
const SCRIPT = '"Brush Script MT", "Segoe Script", cursive';
const SERIF = "Georgia, 'Times New Roman', serif";

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// Parte el texto en líneas que caben en maxW; la última lleva «…» si sobra.
function wrapLines(ctx, text, maxW, maxLines) {
  const words = String(text).split(/\s+/).filter(Boolean);
  const lines = [];
  let line = "";
  const fits = (t) => ctx.measureText(t).width <= maxW;
  const pushLong = (w) => {
    // Palabra más ancha que la línea: se corta por caracteres.
    let part = "";
    for (const ch of w) {
      if (fits(part + ch)) part += ch;
      else {
        lines.push(part);
        part = ch;
      }
    }
    return part;
  };
  for (const w of words) {
    const t = line ? line + " " + w : w;
    if (fits(t)) line = t;
    else if (!line) line = pushLong(w);
    else {
      lines.push(line);
      line = fits(w) ? w : pushLong(w);
    }
  }
  if (line) lines.push(line);
  if (lines.length > maxLines) {
    const kept = lines.slice(0, maxLines);
    let last = kept[maxLines - 1];
    while (last && !fits(last + "…")) last = last.slice(0, -1);
    kept[maxLines - 1] = last.trimEnd() + "…";
    return kept;
  }
  return lines;
}

function loadImage(src) {
  return new Promise((resolve) => {
    if (!src) return resolve(null);
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

// Camión (mismo trazo que el icono de la app, en una caja de 24 × 24).
const TRUCK = [
  "M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2",
  "M15 18H9",
  "M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.62l-3.48-4.35A1 1 0 0 0 17.52 8H14",
];

export async function labelImageBlob(order, city, logoUrl) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(LABEL_IMG_W_MM * S);
  canvas.height = Math.round(LABEL_IMG_H_MM * S);
  const ctx = canvas.getContext("2d");
  ctx.scale(S, S); // a partir de aquí todo va en milímetros
  ctx.textBaseline = "middle";
  const font = (weight, size, family) => (ctx.font = `${weight} ${size}px ${family}`);

  // Marco: fondo blanco dentro, transparente fuera.
  roundRect(ctx, 0.5, 0.5, 89, 59, 3.2);
  ctx.fillStyle = "#FFFFFF";
  ctx.fill();
  ctx.lineWidth = 0.9;
  ctx.strokeStyle = C.wine;
  ctx.stroke();
  roundRect(ctx, 1.5, 1.5, 87, 57, 2.4);
  ctx.lineWidth = 0.3;
  ctx.strokeStyle = C.gold;
  ctx.stroke();

  // Encabezado: logo y marca.
  const logo = await loadImage(logoUrl);
  if (logo) {
    const box = 10;
    const k = Math.min(box / logo.width, box / logo.height);
    const w = logo.width * k;
    const h = logo.height * k;
    ctx.drawImage(logo, 3.2 + (box - w) / 2, 2.6 + (box - h) / 2, w, h);
  }
  ctx.fillStyle = C.ink;
  font(700, 5, SCRIPT);
  ctx.fillText("Thian Candle", 14.4, 6.4);
  font(400, 2, SANS);
  ctx.fillStyle = C.text;
  ctx.fillText("Chispa de ", 14.4, 10.6);
  const wPre = ctx.measureText("Chispa de ").width;
  font(600, 2, SANS);
  ctx.fillStyle = C.red;
  ctx.fillText("luz, fe y aroma", 14.4 + wPre, 10.6);

  // Franja «ENTREGA».
  font(700, 3.4, SERIF);
  const tagText = "ENTREGA";
  const tagW = 2.2 + 3.4 + 1 + ctx.measureText(tagText).width + 2.4;
  const tx = 86.8 - tagW;
  const ty = 3.6;
  const th = 6.2;
  const grad = ctx.createLinearGradient(tx, 0, tx + tagW, 0);
  grad.addColorStop(0, C.wineLight);
  grad.addColorStop(1, C.wineDark);
  ctx.beginPath();
  ctx.moveTo(tx + 2, ty);
  ctx.lineTo(tx + tagW, ty);
  ctx.lineTo(tx + tagW, ty + th);
  ctx.lineTo(tx, ty + th);
  ctx.closePath();
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.fillStyle = C.gold;
  ctx.fillRect(tx, ty + th, tagW, 0.5);
  // Camión
  ctx.save();
  const iz = 3.4 / 24;
  ctx.translate(tx + 2.4, ty + th / 2 - 1.7);
  ctx.scale(iz, iz);
  ctx.strokeStyle = "#FFFFFF";
  ctx.lineWidth = 2;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  TRUCK.forEach((d) => ctx.stroke(new Path2D(d)));
  [17, 7].forEach((cx) => {
    ctx.beginPath();
    ctx.arc(cx, 18, 2, 0, Math.PI * 2);
    ctx.stroke();
  });
  ctx.restore();
  ctx.fillStyle = "#FFFFFF";
  font(700, 3.4, SERIF);
  ctx.fillText(tagText, tx + 2.4 + 3.4 + 1, ty + th / 2 + 0.15);

  // Filas de datos.
  const rows = [
    ["Cliente", order.customer_name],
    ["Teléfono", order.customer_phone],
    ["Dirección", order.delivery_address],
    ["Ciudad / Municipio", city],
    ["N.º de pedido", "#" + order.order_number],
  ];
  const x0 = 3.2;
  const w0 = 83.6;
  const keyW = 19;
  const top = 13.8;
  const bottom = 57.2;
  const gap = 0.9;
  const rh = (bottom - top - gap * (rows.length - 1)) / rows.length;
  rows.forEach(([k, v], idx) => {
    const y = top + idx * (rh + gap);
    // Caja del dato
    roundRect(ctx, x0, y, w0, rh, 1.6);
    ctx.fillStyle = C.field;
    ctx.fill();
    // Etiqueta (lado izquierdo redondeado)
    ctx.save();
    roundRect(ctx, x0, y, w0, rh, 1.6);
    ctx.clip();
    ctx.fillStyle = C.wine;
    ctx.fillRect(x0, y, keyW, rh);
    ctx.restore();
    roundRect(ctx, x0, y, w0, rh, 1.6);
    ctx.lineWidth = 0.25;
    ctx.strokeStyle = C.gold;
    ctx.stroke();
    // Texto de la etiqueta
    font(700, 2.2, SANS);
    ctx.fillStyle = "#FFFFFF";
    const kl = wrapLines(ctx, k, keyW - 2.8, 2);
    const klh = 2.5;
    kl.forEach((t, i) => ctx.fillText(t, x0 + 1.4, y + rh / 2 + (i - (kl.length - 1) / 2) * klh));
    // Texto del dato
    font(600, 3, SANS);
    ctx.fillStyle = C.text;
    const vl = wrapLines(ctx, v || "—", w0 - keyW - 3.6, 2);
    const vlh = 3.35;
    vl.forEach((t, i) => ctx.fillText(t, x0 + keyW + 1.8, y + rh / 2 + (i - (vl.length - 1) / 2) * vlh));
  });
  const png = await new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("No se pudo crear la imagen"))), "image/png"),
  );
  return withDpi(png, DPI);
}

// Añade el bloque pHYs (resolución) después de IHDR, para que los programas
// que lo leen tomen la imagen como 9 × 6 cm y no por los píxeles a 72 ppp.
async function withDpi(blob, dpi) {
  const src = new Uint8Array(await blob.arrayBuffer());
  const ihdrEnd = 8 + 25; // firma + bloque IHDR (13 bytes de datos)
  const ppm = Math.round(dpi / 0.0254);
  const chunk = new Uint8Array(21);
  const dv = new DataView(chunk.buffer);
  dv.setUint32(0, 9);
  chunk.set([0x70, 0x48, 0x59, 0x73], 4); // «pHYs»
  dv.setUint32(8, ppm);
  dv.setUint32(12, ppm);
  chunk[16] = 1; // metros
  dv.setUint32(17, crc32(chunk.subarray(4, 17)));
  const out = new Uint8Array(src.length + chunk.length);
  out.set(src.subarray(0, ihdrEnd), 0);
  out.set(chunk, ihdrEnd);
  out.set(src.subarray(ihdrEnd), ihdrEnd + chunk.length);
  return new Blob([out], { type: "image/png" });
}
