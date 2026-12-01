// Tiny Word (.docx) writer, no dependencies: builds the document XML and
// packs it into an uncompressed zip, which is all a .docx needs.

export type DocBlock =
  | { kind: "title"; text: string }
  | { kind: "heading"; text: string }
  | { kind: "para"; text: string; bold?: boolean; italic?: boolean; size?: number; color?: string; indent?: boolean; spaceAfter?: number }
  | { kind: "runs"; runs: { text: string; bold?: boolean; color?: string }[]; indent?: boolean }
  | { kind: "pageBreak" }
  | { kind: "table"; widths: number[]; rows: DocCell[][]; grid?: boolean } // widths in inches; grid = lines around every cell
  | { kind: "spacer"; size?: number };

export interface DocCell {
  text?: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  size?: number;
  color?: string;
  align?: "left" | "center" | "right";
  top?: boolean; // a line above the cell
  span?: number; // columns this cell covers
  fill?: string; // background colour, e.g. "38761D"
  image?: { id: string; width: number; height: number }; // inches, from downloadDocx's images
}

// A picture packed into the file (only PNG).
export interface DocImage {
  id: string;
  data: Uint8Array;
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const run = (text: string, o: { bold?: boolean; italic?: boolean; underline?: boolean; size?: number; color?: string } = {}) =>
  `<w:r><w:rPr>${o.bold ? "<w:b/>" : ""}${o.italic ? "<w:i/>" : ""}${o.underline ? '<w:u w:val="single"/>' : ""}${o.color ? `<w:color w:val="${o.color}"/>` : ""}${
    o.size ? `<w:sz w:val="${o.size * 2}"/>` : ""
  }</w:rPr><w:t xml:space="preserve">${esc(text)}</w:t></w:r>`;

const para = (inner: string, o: { indent?: boolean; after?: number; style?: string } = {}) =>
  `<w:p><w:pPr>${o.style ? `<w:pStyle w:val="${o.style}"/>` : ""}<w:spacing w:after="${o.after ?? 80}"/>${
    o.indent ? '<w:ind w:left="360"/>' : ""
  }</w:pPr>${inner}</w:p>`;

const EMU = 914400; // per inch
const TWIP = 1440; // per inch

function imageXml(rid: string, n: number, w: number, h: number) {
  const cx = Math.round(w * EMU);
  const cy = Math.round(h * EMU);
  return (
    `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${n}" name="Picture ${n}"/>` +
    '<a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">' +
    `<pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="${n}" name="Picture ${n}"/><pic:cNvPicPr/></pic:nvPicPr>` +
    `<pic:blipFill><a:blip r:embed="${rid}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>` +
    `<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic>` +
    "</a:graphicData></a:graphic></wp:inline></w:drawing></w:r>"
  );
}

const GRID =
  "<w:tblBorders>" +
  ["top", "left", "bottom", "right", "insideH", "insideV"].map((s) => `<w:${s} w:val="single" w:sz="4" w:space="0" w:color="BFBFBF"/>`).join("") +
  "</w:tblBorders>";

function tableXml(b: Extract<DocBlock, { kind: "table" }>, imageRid: (id: string) => string, nextPic: () => number) {
  const grid = b.widths.map((w) => `<w:gridCol w:w="${Math.round(w * TWIP)}"/>`).join("");
  const rows = b.rows
    .map((row) => {
      let col = 0;
      const cells = row
        .map((c) => {
          const span = c.span ?? 1;
          const w = b.widths.slice(col, col + span).reduce((a, x) => a + x, 0);
          col += span;
          const inner = c.image ? imageXml(imageRid(c.image.id), nextPic(), c.image.width, c.image.height) : run(c.text ?? "", c);
          return (
            `<w:tc><w:tcPr><w:tcW w:w="${Math.round(w * TWIP)}" w:type="dxa"/>${span > 1 ? `<w:gridSpan w:val="${span}"/>` : ""}` +
            `${c.top ? '<w:tcBorders><w:top w:val="single" w:sz="8" w:space="0" w:color="222222"/></w:tcBorders>' : ""}` +
            `${c.fill ? `<w:shd w:val="clear" w:color="auto" w:fill="${c.fill}"/><w:vAlign w:val="center"/>` : ""}</w:tcPr>` +
            `<w:p><w:pPr><w:spacing w:before="0" w:after="0"/>${c.align && c.align !== "left" ? `<w:jc w:val="${c.align}"/>` : ""}</w:pPr>${inner}</w:p></w:tc>`
          );
        })
        .join("");
      return `<w:tr>${cells}</w:tr>`;
    })
    .join("");
  return (
    `<w:tbl><w:tblPr><w:tblW w:w="${Math.round(b.widths.reduce((a, x) => a + x, 0) * TWIP)}" w:type="dxa"/>${b.grid ? GRID : ""}<w:tblLayout w:type="fixed"/>` +
    `<w:tblCellMar><w:left w:w="60" w:type="dxa"/><w:right w:w="60" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>${grid}</w:tblGrid>${rows}</w:tbl>` +
    // Word needs a paragraph between two tables; this one is 3pt high
    '<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="60" w:lineRule="exact"/></w:pPr></w:p>'
  );
}

function documentXml(blocks: DocBlock[], imageRid: (id: string) => string = (id) => id) {
  let pic = 0;
  const nextPic = () => ++pic;
  const body = blocks
    .map((b) => {
      if (b.kind === "title") return para(run(b.text, { bold: true, size: 18 }), { after: 120 });
      if (b.kind === "heading") return para(run(b.text, { bold: true, size: 13, color: "C90016" }), { after: 80 });
      if (b.kind === "pageBreak") return '<w:p><w:r><w:br w:type="page"/></w:r></w:p>';
      if (b.kind === "table") return tableXml(b, imageRid, nextPic);
      if (b.kind === "spacer") return `<w:p><w:pPr><w:spacing w:after="0"/></w:pPr>${run(" ", { size: b.size ?? 11 })}</w:p>`;
      if (b.kind === "runs") return para(b.runs.map((r) => run(r.text, r)).join(""), { indent: b.indent });
      return para(run(b.text, b), { indent: b.indent, after: b.spaceAfter });
    })
    .join("");
  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"' +
    ' xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"><w:body>' +
    body +
    '<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1080" w:right="1080" w:bottom="1080" w:left="1080" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr>' +
    "</w:body></w:document>"
  );
}

const STYLES =
  '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
  '<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr>' +
  '<w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/><w:sz w:val="22"/></w:rPr></w:rPrDefault></w:docDefaults></w:styles>';

const FILES = (doc: string, images: DocImage[] = []): [string, string | Uint8Array][] => [
  [
    "[Content_Types].xml",
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' +
      '<Default Extension="png" ContentType="image/png"/>' +
      '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
      '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>',
  ],
  [
    "_rels/.rels",
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
  ],
  [
    "word/_rels/document.xml.rels",
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
      images
        .map((im, i) => `<Relationship Id="rIdImg${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/image${i + 1}.png"/>`)
        .join("") +
      "</Relationships>",
  ],
  ["word/document.xml", doc],
  ["word/styles.xml", STYLES],
  ...images.map((im, i): [string, Uint8Array] => [`word/media/image${i + 1}.png`, im.data]),
];

// --- minimal zip (stored, no compression) ---
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
const crc32 = (b: Uint8Array) => {
  let c = 0xffffffff;
  for (let i = 0; i < b.length; i++) c = CRC_TABLE[(c ^ b[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};

function zip(files: [string, string | Uint8Array][]): Uint8Array {
  const enc = new TextEncoder();
  const parts: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  for (const [name, content] of files) {
    const nameB = enc.encode(name);
    const data = typeof content === "string" ? enc.encode(content) : content;
    const crc = crc32(data);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint32(14, crc, true);
    local.setUint32(18, data.length, true);
    local.setUint32(22, data.length, true);
    local.setUint16(26, nameB.length, true);
    parts.push(new Uint8Array(local.buffer), nameB, data);
    const cen = new DataView(new ArrayBuffer(46));
    cen.setUint32(0, 0x02014b50, true);
    cen.setUint16(4, 20, true);
    cen.setUint16(6, 20, true);
    cen.setUint32(16, crc, true);
    cen.setUint32(20, data.length, true);
    cen.setUint32(24, data.length, true);
    cen.setUint16(28, nameB.length, true);
    cen.setUint32(42, offset, true);
    central.push(new Uint8Array(cen.buffer), nameB);
    offset += 30 + nameB.length + data.length;
  }
  const cenSize = central.reduce((n, p) => n + p.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, cenSize, true);
  end.setUint32(16, offset, true);
  const all = [...parts, ...central, new Uint8Array(end.buffer)];
  const out = new Uint8Array(all.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of all) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

export function downloadDocx(filename: string, blocks: DocBlock[], images: DocImage[] = []) {
  const rid = (id: string) => `rIdImg${images.findIndex((im) => im.id === id) + 1}`;
  const bytes = zip(FILES(documentXml(blocks, rid), images));
  const blob = new Blob([bytes as BlobPart], { type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
