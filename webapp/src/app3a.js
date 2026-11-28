/* ================= Markdown (zapiski) ================= */
function inl(s) {
  const out = [], re = /(\*\*\*(.+?)\*\*\*|\*\*(.+?)\*\*|__(.+?)__|\*(?!\s)(.+?)\*|`([^`]+)`)/g;
  let last = 0, m;
  while ((m = re.exec(s))) {
    if (m.index > last) out.push({ x: s.slice(last, m.index) });
    if (m[2]) out.push({ x: m[2], b: 1, i: 1 });
    else if (m[3] || m[4]) out.push({ x: m[3] || m[4], b: 1 });
    else if (m[5]) out.push({ x: m[5], i: 1 });
    else out.push({ x: m[6], c: 1 });
    last = re.lastIndex;
  }
  if (last < s.length) out.push({ x: s.slice(last) });
  return out;
}
const SEP_ROW = /^\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?$/;
function mdParse(md) {
  const L = String(md || '').replace(/\r/g, '').split('\n'), out = [];
  let i = 0, para = [];
  const flush = () => { if (para.length) { out.push({ t: 'p', runs: inl(para.join(' ')) }); para = []; } };
  while (i < L.length) {
    const tr = L[i].trim();
    if (!tr) { flush(); i++; continue; }
    let m;
    if ((m = /^(#{1,6})\s+(.*)$/.exec(tr))) { flush(); out.push({ t: 'h', l: Math.min(3, m[1].length), runs: inl(m[2].replace(/\s*#+\s*$/, '')) }); i++; continue; }
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(tr)) { flush(); out.push({ t: 'hr' }); i++; continue; }
    if (tr[0] === '|') {
      flush(); const rows = [];
      while (i < L.length && L[i].trim()[0] === '|') { rows.push(L[i].trim()); i++; }
      const cells = r => r.replace(/^\|/, '').replace(/\|$/, '').split('|').map(c => inl(c.trim()));
      const hasSep = rows.length > 1 && SEP_ROW.test(rows[1]);
      const body = rows.filter(r => !SEP_ROW.test(r)).map(cells);
      const nc = Math.max(...body.map(r => r.length));
      body.forEach(r => { while (r.length < nc) r.push([]); });
      out.push({ t: 'table', head: hasSep, rows: body, nc }); continue;
    }
    if ((m = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/.exec(L[i]))) {
      flush(); const ind = m[1].replace(/\t/g, '  ').length;
      out.push({ t: 'li', lvl: Math.min(2, Math.floor(ind / 2)), ord: /\d/.test(m[2]), runs: inl(m[3]) }); i++; continue;
    }
    if (tr[0] === '>') {
      flush(); const q = [];
      while (i < L.length && L[i].trim()[0] === '>') { q.push(L[i].trim().replace(/^>\s?/, '')); i++; }
      out.push({ t: 'q', runs: inl(q.join(' ')) }); continue;
    }
    const prev = out[out.length - 1];
    if (!para.length && prev && prev.t === 'li' && /^\s{2,}/.test(L[i])) { prev.runs = prev.runs.concat(inl(' ' + tr)); i++; continue; }
    para.push(tr); i++;
  }
  flush(); return out;
}
const runsHtml = r => r.map(x => { let h = esc(x.x); if (x.c) h = '<code>' + h + '</code>'; if (x.i) h = '<em>' + h + '</em>'; if (x.b) h = '<strong>' + h + '</strong>'; return h; }).join('');
const runsText = r => r.map(x => x.x).join('');
const BUL = ['•', '◦', '▪'];
function mdHtml(md) {
  const out = [], cnt = [0, 0, 0];
  for (const b of mdParse(md)) {
    if (b.t !== 'li') cnt.fill(0);
    if (b.t === 'h') out.push(`<h${b.l}>${runsHtml(b.runs)}</h${b.l}>`);
    else if (b.t === 'p') out.push(`<p>${runsHtml(b.runs)}</p>`);
    else if (b.t === 'q') out.push(`<blockquote>${runsHtml(b.runs)}</blockquote>`);
    else if (b.t === 'hr') out.push('<hr>');
    else if (b.t === 'li') {
      let lab;
      if (b.ord) { cnt[b.lvl]++; for (let k = b.lvl + 1; k < 3; k++) cnt[k] = 0; lab = cnt[b.lvl] + '.'; }
      else { cnt[b.lvl] = 0; for (let k = b.lvl + 1; k < 3; k++) cnt[k] = 0; lab = BUL[b.lvl]; }
      out.push(`<div class="li" style="padding-left:${b.lvl * 20}px"><span class="bl">${lab}</span><span class="lt">${runsHtml(b.runs)}</span></div>`);
    } else if (b.t === 'table') {
      const tr = (r, tag) => '<tr>' + r.map(c => `<${tag}>${runsHtml(c)}</${tag}>`).join('') + '</tr>';
      out.push('<div class="tw"><table>' + b.rows.map((r, k) => tr(r, b.head && k === 0 ? 'th' : 'td')).join('') + '</table></div>');
    }
  }
  return out.join('');
}
function mdPlain(md) {
  return mdParse(md).map(b => b.t === 'li' ? '• ' + runsText(b.runs) : b.t === 'table' ? b.rows.map(r => r.map(runsText).join(' – ')).join('\n') : b.t === 'hr' ? '' : runsText(b.runs)).filter(Boolean).join('\n');
}
const titleOf = md => { const b = mdParse(md).find(x => x.t === 'h'); return b ? runsText(b.runs).trim().slice(0, 80) : ''; };
function cleanMd(t) {
  t = String(t || '').trim();
  const m = /^```(?:markdown|md)?\s*\n([\s\S]*?)\n```$/i.exec(t); if (m) t = m[1].trim();
  return t;
}

/* ================= Word (.docx) – brez knjižnic ================= */
const CRC_T = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(u) { let c = 0xFFFFFFFF; for (let i = 0; i < u.length; i++) c = CRC_T[(c ^ u[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
function zipStore(files, mime) {
  const enc = new TextEncoder(), chunks = [], cd = []; let off = 0, cds = 0;
  const now = new Date(), dt = (((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate()) & 0xFFFF, tm = ((now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1)) & 0xFFFF;
  for (const f of files) {
    const nm = enc.encode(f.name), data = typeof f.data === 'string' ? enc.encode(f.data) : f.data, crc = crc32(data), sz = data.length;
    const h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, 0, true); h.setUint16(10, tm, true); h.setUint16(12, dt, true);
    h.setUint32(14, crc, true); h.setUint32(18, sz, true); h.setUint32(22, sz, true); h.setUint16(26, nm.length, true); h.setUint16(28, 0, true);
    chunks.push(h.buffer, nm, data);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint16(10, 0, true); c.setUint16(12, tm, true); c.setUint16(14, dt, true);
    c.setUint32(16, crc, true); c.setUint32(20, sz, true); c.setUint32(24, sz, true); c.setUint16(28, nm.length, true);
    c.setUint32(42, off, true);
    cd.push(c.buffer, nm); cds += 46 + nm.length; off += 30 + nm.length + sz;
  }
  const e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, cds, true); e.setUint32(16, off, true);
  return new Blob([...chunks, ...cd, e.buffer], { type: mime });
}
const xe = s => String(s).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const WNS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
function wRun(r, o = {}) {
  let p = '';
  if (r.c) p += '<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas" w:cs="Consolas"/>';
  if (r.b || o.b) p += '<w:b/>'; if (r.i || o.i) p += '<w:i/>';
  if (o.color) p += `<w:color w:val="${o.color}"/>`;
  if (r.c) p += '<w:shd w:val="clear" w:color="auto" w:fill="F0F0F0"/>';
  return `<w:r>${p ? '<w:rPr>' + p + '</w:rPr>' : ''}<w:t xml:space="preserve">${xe(r.x)}</w:t></w:r>`;
}
const wRuns = (runs, o) => runs.map(r => wRun(r, o)).join('');
const wP = (style, inner, ppr = '') => `<w:p><w:pPr>${style ? `<w:pStyle w:val="${style}"/>` : ''}${ppr}</w:pPr>${inner}</w:p>`;
function wTable(rows, head, nc) {
  const W = 9638, cw = Math.floor(W / nc);
  const tc = (c, hd) => `<w:tc><w:tcPr><w:tcW w:w="${cw}" w:type="dxa"/>${hd ? '<w:shd w:val="clear" w:color="auto" w:fill="DCEFEC"/>' : ''}</w:tcPr>${wP('', wRuns(c.length ? c : [{ x: '' }], hd ? { b: 1 } : {}), '<w:spacing w:before="40" w:after="40"/>')}</w:tc>`;
  return `<w:tbl><w:tblPr><w:tblStyle w:val="TableGrid"/><w:tblW w:w="${cw * nc}" w:type="dxa"/><w:tblLayout w:type="fixed"/></w:tblPr><w:tblGrid>${('<w:gridCol w:w="' + cw + '"/>').repeat(nc)}</w:tblGrid>` +
    rows.map((r, k) => `<w:tr>${k === 0 && head ? '<w:trPr><w:tblHeader/></w:trPr>' : ''}${r.map(c => tc(c, head && k === 0)).join('')}</w:tr>`).join('') + '</w:tbl>' + wP('', '', '<w:spacing w:after="0"/>');
}
function docxBlocks(blocks, nums) {
  let body = '', open = null;
  for (const b of blocks) {
    if (b.t !== 'li') open = null;
    if (b.t === 'h') body += wP('Heading' + b.l, wRuns(b.runs));
    else if (b.t === 'p') body += wP('', wRuns(b.runs));
    else if (b.t === 'q') body += wP('Quote', wRuns(b.runs));
    else if (b.t === 'hr') body += wP('', '', '<w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="BFBFBF"/></w:pBdr>');
    else if (b.t === 'li') {
      let id = 1;
      if (b.ord) { if (open == null) { open = nums.length + 2; nums.push(open); } id = open; } else if (b.lvl === 0) open = null;
      body += wP('ListParagraph', wRuns(b.runs), `<w:numPr><w:ilvl w:val="${b.lvl}"/><w:numId w:val="${id}"/></w:numPr>`);
    } else if (b.t === 'table') body += wTable(b.rows, b.head, b.nc);
  }
  return body;
}
function makeDocx(note, o = {}) {
  const nums = [];
  let body = wP('Title', wRun({ x: note.title || 'Zapisek' }));
  let md = note.md || '', bl = mdParse(md);
  // če se zapis začne z naslovom, ki je enak naslovu zapiska, ga ne ponavljaj
  if (bl[0] && bl[0].t === 'h' && bl[0].l === 1 && runsText(bl[0].runs).trim() === (note.title || '').trim()) bl = bl.slice(1);
  body += docxBlocks(bl, nums);
  if (o.cards && note.cards && note.cards.length) {
    body += wP('Heading1', wRun({ x: 'Kartice za učenje' }));
    body += wTable([[[{ x: 'Vprašanje' }], [{ x: 'Odgovor' }]], ...note.cards.map(c => [inl(c.q), inl(c.a)])], true, 2);
  }
  if (o.transcript && note.transcript) {
    body += wP('Heading1', wRun({ x: 'Prepis govora' }));
    note.transcript.split(/\n{2,}/).forEach(t => { if (t.trim()) body += wP('', wRun({ x: t.trim() })); });
  }
  const sect = '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr>';
  const doc = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ${WNS}><w:body>${body}${sect}</w:body></w:document>`;
  const sty = (id, name, ppr, rpr, extra = '') => `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/>${extra}<w:qFormat/><w:pPr>${ppr}</w:pPr><w:rPr>${rpr}</w:rPr></w:style>`;
  const hr = (sz, bf) => `<w:b/><w:color w:val="0F766E"/><w:sz w:val="${sz}"/><w:szCs w:val="${sz}"/>`;
  const styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles ${WNS}>` +
    '<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:eastAsia="Calibri" w:cs="Calibri"/><w:sz w:val="22"/><w:szCs w:val="22"/><w:lang w:val="sl-SI" w:eastAsia="sl-SI" w:bidi="ar-SA"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>' +
    '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>' +
    sty('Title', 'Title', '<w:spacing w:after="240"/>', hr(44)) +
    sty('Heading1', 'heading 1', '<w:keepNext/><w:keepLines/><w:spacing w:before="320" w:after="120"/><w:outlineLvl w:val="0"/>', hr(32)) +
    sty('Heading2', 'heading 2', '<w:keepNext/><w:keepLines/><w:spacing w:before="240" w:after="80"/><w:outlineLvl w:val="1"/>', hr(26)) +
    sty('Heading3', 'heading 3', '<w:keepNext/><w:keepLines/><w:spacing w:before="200" w:after="60"/><w:outlineLvl w:val="2"/>', hr(23)) +
    sty('ListParagraph', 'List Paragraph', '<w:spacing w:after="60"/><w:ind w:left="720"/>', '') +
    sty('Quote', 'Quote', '<w:pBdr><w:left w:val="single" w:sz="18" w:space="8" w:color="0F766E"/></w:pBdr><w:spacing w:before="120" w:after="120"/><w:ind w:left="360"/>', '<w:i/><w:color w:val="404040"/>') +
    '<w:style w:type="table" w:default="1" w:styleId="TableNormal"><w:name w:val="Normal Table"/><w:uiPriority w:val="99"/><w:semiHidden/><w:unhideWhenUsed/><w:tblPr><w:tblInd w:w="0" w:type="dxa"/><w:tblCellMar><w:top w:w="0" w:type="dxa"/><w:left w:w="108" w:type="dxa"/><w:bottom w:w="0" w:type="dxa"/><w:right w:w="108" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style>' +
    '<w:style w:type="table" w:styleId="TableGrid"><w:name w:val="Table Grid"/><w:basedOn w:val="TableNormal"/><w:uiPriority w:val="39"/><w:tblPr><w:tblBorders>' +
    ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(s => `<w:${s} w:val="single" w:sz="4" w:space="0" w:color="BFBFBF"/>`).join('') + '</w:tblBorders></w:tblPr></w:style></w:styles>';
  const lvl = (i, fmt, txt, left) => `<w:lvl w:ilvl="${i}"><w:start w:val="1"/><w:numFmt w:val="${fmt}"/><w:lvlText w:val="${txt}"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="${left}" w:hanging="360"/></w:pPr></w:lvl>`;
  const numbering = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:numbering ${WNS}>` +
    `<w:abstractNum w:abstractNumId="0"><w:multiLevelType w:val="hybridMultilevel"/>${lvl(0, 'bullet', '•', 720)}${lvl(1, 'bullet', '◦', 1080)}${lvl(2, 'bullet', '▪', 1440)}</w:abstractNum>` +
    `<w:abstractNum w:abstractNumId="1"><w:multiLevelType w:val="hybridMultilevel"/>${lvl(0, 'decimal', '%1.', 720)}${lvl(1, 'lowerLetter', '%2)', 1080)}${lvl(2, 'lowerRoman', '%3.', 1440)}</w:abstractNum>` +
    '<w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>' +
    nums.map(n => `<w:num w:numId="${n}"><w:abstractNumId w:val="1"/><w:lvlOverride w:ilvl="0"><w:startOverride w:val="1"/></w:lvlOverride></w:num>`).join('') + '</w:numbering>';
  const ct = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' +
    '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
    '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>' +
    '<Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/>' +
    '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>';
  const rels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>';
  const drels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering" Target="numbering.xml"/></Relationships>';
  const iso = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
  const core = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${xe(note.title || 'Zapisek')}</dc:title><dc:creator>SnemalniZapiski</dc:creator><dcterms:created xsi:type="dcterms:W3CDTF">${iso}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${iso}</dcterms:modified></cp:coreProperties>`;
  return zipStore([
    { name: '[Content_Types].xml', data: ct }, { name: '_rels/.rels', data: rels }, { name: 'word/document.xml', data: doc },
    { name: 'word/_rels/document.xml.rels', data: drels }, { name: 'word/styles.xml', data: styles }, { name: 'word/numbering.xml', data: numbering },
    { name: 'docProps/core.xml', data: core }
  ], 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
}
