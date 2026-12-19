// Generated from Typesheet core table engine (zero dependencies)
const MAX_XLSX_BYTES = 12 * 1024 * 1024;
const MAX_XML_BYTES = 16 * 1024 * 1024;
const MAX_ZIP_ENTRIES = 512;
const MAX_SHARED_STRINGS = 50_000;
const MAX_XLSX_COLS = 128;
const MAX_XLSX_ROWS = 10_000;
function safeCodePoint(n) {
    if (!Number.isInteger(n) || n > 0x10ffff || (n >= 0xd800 && n <= 0xdfff))
        return "";
    if (n < 0x20 && n !== 0x09 && n !== 0x0a && n !== 0x0d)
        return "";
    return String.fromCodePoint(n);
}
/**
 * Single-pass XML entity decoder (prevents double-unescaping `&amp;lt;` -> `<`).
 */
function decodeXmlEntities(s) {
    return s
        .replace(/&(amp|lt|gt|quot|apos|#x[0-9a-fA-F]{1,8}|#\d{1,8});/g, (full, entity) => {
        if (entity === "amp")
            return "&";
        if (entity === "lt")
            return "<";
        if (entity === "gt")
            return ">";
        if (entity === "quot")
            return '"';
        if (entity === "apos")
            return "'";
        if (entity.startsWith("#x"))
            return safeCodePoint(Number.parseInt(entity.slice(2), 16));
        if (entity.startsWith("#"))
            return safeCodePoint(Number.parseInt(entity.slice(1), 10));
        return full;
    })
        .replace(/\0/g, "");
}
function colRefToIndex(ref) {
    const letters = ref.match(/^[A-Z]+/i)?.[0]?.toUpperCase() ?? "";
    if (letters.length > 4)
        return MAX_XLSX_COLS;
    let idx = 0;
    for (let i = 0; i < letters.length; i++) {
        idx = idx * 26 + (letters.charCodeAt(i) - 64);
    }
    return Math.max(0, idx - 1);
}
async function inflateRaw(compressed, maxBytes) {
    const stream = new Blob([compressed]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
    const reader = stream.getReader();
    const chunks = [];
    let total = 0;
    while (true) {
        const { done, value } = await reader.read();
        if (done)
            break;
        if (value) {
            total += value.byteLength;
            if (total > maxBytes) {
                await reader.cancel().catch(() => { });
                throw new Error("Workbook XML is too large to parse.");
            }
            chunks.push(value);
        }
    }
    const out = new Uint8Array(total);
    let offset = 0;
    for (const c of chunks) {
        out.set(c, offset);
        offset += c.byteLength;
    }
    return out;
}
async function readZipEntries(bytes) {
    if (bytes.byteLength < 22)
        throw new Error("This file doesn't look like a valid .xlsx workbook.");
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let eocd = -1;
    const minPos = Math.max(0, bytes.byteLength - 65_557);
    for (let i = bytes.byteLength - 22; i >= minPos; i--) {
        if (view.getUint32(i, true) === 0x06054b50) {
            eocd = i;
            break;
        }
    }
    if (eocd < 0)
        throw new Error("This file doesn't look like a valid .xlsx workbook.");
    const entryCount = Math.min(view.getUint16(eocd + 10, true), MAX_ZIP_ENTRIES);
    const cdOffset = view.getUint32(eocd + 16, true);
    const decoder = new TextDecoder("utf-8");
    const wanted = [];
    let ptr = cdOffset;
    for (let i = 0; i < entryCount; i++) {
        if (ptr + 46 > bytes.byteLength || view.getUint32(ptr, true) !== 0x02014b50)
            break;
        const method = view.getUint16(ptr + 10, true);
        const compSize = view.getUint32(ptr + 20, true);
        const nameLen = view.getUint16(ptr + 28, true);
        const extraLen = view.getUint16(ptr + 30, true);
        const commentLen = view.getUint16(ptr + 32, true);
        const localOffset = view.getUint32(ptr + 42, true);
        if (ptr + 46 + nameLen > bytes.byteLength)
            break;
        const name = decoder.decode(bytes.subarray(ptr + 46, ptr + 46 + nameLen));
        ptr += 46 + nameLen + extraLen + commentLen;
        if (name === "xl/sharedStrings.xml" ||
            name === "xl/styles.xml" ||
            name === "xl/workbook.xml" ||
            name === "xl/_rels/workbook.xml.rels" ||
            /^xl\/worksheets\/[^/]+\.xml$/i.test(name)) {
            wanted.push({ name, method, compSize, localOffset });
        }
    }
    const out = new Map();
    let remainingBudget = MAX_XML_BYTES;
    for (const entry of wanted) {
        if (entry.localOffset + 30 > bytes.byteLength || view.getUint32(entry.localOffset, true) !== 0x04034b50)
            continue;
        const localNameLen = view.getUint16(entry.localOffset + 26, true);
        const localExtraLen = view.getUint16(entry.localOffset + 28, true);
        const dataStart = entry.localOffset + 30 + localNameLen + localExtraLen;
        if (dataStart < 0 || dataStart + entry.compSize > bytes.byteLength) {
            throw new Error("This file doesn't look like a valid .xlsx workbook.");
        }
        const slice = bytes.subarray(dataStart, dataStart + entry.compSize);
        if (entry.method === 0) {
            if (slice.byteLength > remainingBudget)
                throw new Error("Workbook XML is too large to parse.");
            remainingBudget -= slice.byteLength;
            out.set(entry.name, slice);
        }
        else if (entry.method === 8) {
            const inflated = await inflateRaw(slice, remainingBudget);
            remainingBudget -= inflated.byteLength;
            out.set(entry.name, inflated);
        }
    }
    return out;
}
function isTagNameBoundary(ch) {
    return ch === undefined || ch === ">" || ch === "/" || ch === " " || ch === "\t" || ch === "\r" || ch === "\n";
}
/**
 * Linear O(N) tag scanner using indexOf slicing (never runs regex `[\s\S]*?` over multi-MB XML).
 */
function scanXmlBlocks(xml, tagName, maxItems, onBlock) {
    const openToken = `<${tagName}`;
    const closeToken = `</${tagName}>`;
    let cursor = 0;
    let count = 0;
    while (count < maxItems && cursor < xml.length) {
        const start = xml.indexOf(openToken, cursor);
        if (start < 0)
            break;
        const afterName = xml[start + openToken.length];
        if (!isTagNameBoundary(afterName)) {
            cursor = start + openToken.length;
            continue;
        }
        const gt = xml.indexOf(">", start + openToken.length);
        if (gt < 0)
            break;
        const selfClosing = xml[gt - 1] === "/";
        const attrs = xml.slice(start + openToken.length, selfClosing ? gt - 1 : gt);
        if (selfClosing) {
            onBlock(attrs, "");
            count++;
            cursor = gt + 1;
            continue;
        }
        const close = xml.indexOf(closeToken, gt + 1);
        if (close < 0)
            break;
        const inner = xml.slice(gt + 1, close);
        onBlock(attrs, inner);
        count++;
        cursor = close + closeToken.length;
    }
}
function extractTextNodes(inner) {
    const parts = [];
    scanXmlBlocks(inner, "t", 256, (_attrs, body) => {
        parts.push(decodeXmlEntities(body));
    });
    return parts.join("");
}
function parseSharedStrings(xml) {
    const strings = [];
    scanXmlBlocks(xml, "si", MAX_SHARED_STRINGS, (_attrs, body) => {
        strings.push(extractTextNodes(body));
    });
    return strings;
}
const BUILTIN_DATE_FMTS = new Set([14, 15, 16, 17, 18, 19, 20, 21, 22, 27, 30, 36, 45, 46, 47, 50, 57]);
const BUILTIN_PERCENT_FMTS = new Set([9, 10]);
function classifyCustomFormatCode(code) {
    const cleaned = code
        .replace(/"[^"]*"/g, "")
        .replace(/\\./g, "")
        .replace(/\[[^\]]*\]/g, "")
        .toLowerCase();
    if (cleaned.includes("%"))
        return "percent";
    if (/[ymd]/.test(cleaned) && !/[#?]/.test(cleaned))
        return "date";
    return "plain";
}
function parseCellStyleFormats(stylesXml) {
    if (!stylesXml)
        return [];
    const customFmts = new Map();
    scanXmlBlocks(stylesXml, "numFmt", 1024, (attrs) => {
        const idMatch = /\bnumFmtId="(\d+)"/.exec(attrs);
        const codeMatch = /\bformatCode="([^"]*)"/.exec(attrs);
        if (idMatch && codeMatch) {
            const id = Number.parseInt(idMatch[1], 10);
            customFmts.set(id, classifyCustomFormatCode(decodeXmlEntities(codeMatch[1])));
        }
    });
    const xfsStart = stylesXml.indexOf("<cellXfs");
    if (xfsStart < 0)
        return [];
    const xfsEnd = stylesXml.indexOf("</cellXfs>", xfsStart);
    const xfsSection = xfsEnd >= 0 ? stylesXml.slice(xfsStart, xfsEnd) : stylesXml.slice(xfsStart);
    const formats = [];
    scanXmlBlocks(xfsSection, "xf", 2048, (attrs) => {
        const idMatch = /\bnumFmtId="(\d+)"/.exec(attrs);
        const numFmtId = idMatch ? Number.parseInt(idMatch[1], 10) : 0;
        if (BUILTIN_DATE_FMTS.has(numFmtId))
            formats.push("date");
        else if (BUILTIN_PERCENT_FMTS.has(numFmtId))
            formats.push("percent");
        else
            formats.push(customFmts.get(numFmtId) ?? "plain");
    });
    return formats;
}
/**
 * Converts an Excel 1900-system serial date number (accounting for Lotus 1-2-3 1900 leap-year offset)
 * into an ISO `YYYY-MM-DD` string.
 */
function excelSerialToIsoDate(serial) {
    if (!Number.isFinite(serial) || serial < 1 || serial > 2958465)
        return null;
    const wholeDays = Math.floor(serial);
    const adjustedDays = wholeDays >= 60 ? wholeDays - 1 : wholeDays;
    const epochMs = Date.UTC(1899, 11, 31);
    const dt = new Date(epochMs + adjustedDays * 86_400_000);
    if (Number.isNaN(dt.getTime()))
        return null;
    return dt.toISOString().slice(0, 10);
}
function parseWorksheetRows(xml, shared, styleFormats) {
    const rows = [];
    scanXmlBlocks(xml, "row", MAX_XLSX_ROWS, (_rowAttrs, rowBody) => {
        const cells = [];
        let fallbackCol = 0;
        scanXmlBlocks(rowBody, "c", MAX_XLSX_COLS * 2, (attrs, inner) => {
            const refMatch = /\br="([^"]+)"/.exec(attrs);
            const colIdx = refMatch ? colRefToIndex(refMatch[1]) : fallbackCol;
            fallbackCol = colIdx + 1;
            if (colIdx < 0 || colIdx >= MAX_XLSX_COLS)
                return;
            const typeMatch = /\bt="([^"]+)"/.exec(attrs);
            const cellType = typeMatch?.[1] ?? "";
            const styleMatch = /\bs="(\d+)"/.exec(attrs);
            const styleIdx = styleMatch ? Number.parseInt(styleMatch[1], 10) : -1;
            const fmtKind = styleIdx >= 0 ? (styleFormats[styleIdx] ?? "plain") : "plain";
            let value = "";
            if (cellType === "inlineStr") {
                value = extractTextNodes(inner);
            }
            else {
                let raw = "";
                scanXmlBlocks(inner, "v", 1, (_vAttrs, vBody) => {
                    raw = decodeXmlEntities(vBody);
                });
                if (cellType === "s") {
                    const idx = Number.parseInt(raw, 10);
                    value = Number.isFinite(idx) && idx >= 0 && shared[idx] !== undefined ? shared[idx] : "";
                }
                else if (cellType === "b") {
                    value = raw === "1" ? "true" : raw === "0" ? "false" : raw;
                }
                else if (cellType === "str" || cellType === "e") {
                    value = cellType === "e" ? "" : raw;
                }
                else if (raw !== "") {
                    const num = Number(raw);
                    if (Number.isFinite(num) && fmtKind === "date") {
                        value = excelSerialToIsoDate(num) ?? raw;
                    }
                    else if (Number.isFinite(num) && fmtKind === "percent") {
                        const pct = Math.round(num * 100 * 10000) / 10000;
                        value = `${pct}%`;
                    }
                    else {
                        value = raw;
                    }
                }
            }
            while (cells.length < colIdx)
                cells.push("");
            cells[colIdx] = value;
        });
        if (cells.some((c) => c.trim() !== ""))
            rows.push(cells);
    });
    return rows;
}
function resolveWorkbookSheets(entries, decoder) {
    const wbBytes = entries.get("xl/workbook.xml");
    const relsBytes = entries.get("xl/_rels/workbook.xml.rels");
    if (wbBytes && relsBytes) {
        const relMap = new Map();
        const relsXml = decoder.decode(relsBytes);
        scanXmlBlocks(relsXml, "Relationship", 256, (attrs) => {
            const id = /\bId="([^"]+)"/.exec(attrs)?.[1];
            const target = /\bTarget="([^"]+)"/.exec(attrs)?.[1];
            if (id && target) {
                const normalized = target.startsWith("/") ? target.slice(1) : target.startsWith("xl/") ? target : `xl/${target.replace(/^\.\//, "")}`;
                relMap.set(id, normalized);
            }
        });
        const wbXml = decoder.decode(wbBytes);
        const sheets = [];
        scanXmlBlocks(wbXml, "sheet", 128, (attrs) => {
            const state = /\bstate="([^"]+)"/.exec(attrs)?.[1];
            if (state === "hidden" || state === "veryHidden")
                return;
            const name = decodeXmlEntities(/\bname="([^"]+)"/.exec(attrs)?.[1] ?? `Sheet ${sheets.length + 1}`);
            const rid = /\br:id="([^"]+)"/.exec(attrs)?.[1] ?? /\bid="([^"]+)"/.exec(attrs)?.[1];
            const entryPath = rid ? relMap.get(rid) : undefined;
            if (entryPath && entries.has(entryPath)) {
                sheets.push({ index: sheets.length, name, entryPath });
            }
        });
        if (sheets.length > 0)
            return sheets;
    }
    const fallback = [...entries.keys()]
        .filter((k) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(k))
        .sort((a, b) => {
        const na = Number.parseInt(/sheet(\d+)\.xml$/i.exec(a)?.[1] ?? "0", 10);
        const nb = Number.parseInt(/sheet(\d+)\.xml$/i.exec(b)?.[1] ?? "0", 10);
        return na - nb;
    });
    return fallback.map((entryPath, index) => ({ index, name: `Sheet ${index + 1}`, entryPath }));
}
function escapeCsvCell(v) {
    return /[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}
export async function listXlsxSheets(input) {
    const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
    if (bytes.byteLength > MAX_XLSX_BYTES) {
        throw new Error("Excel workbook is too large (max 12 MB).");
    }
    const entries = await readZipEntries(bytes);
    const decoder = new TextDecoder("utf-8");
    return resolveWorkbookSheets(entries, decoder);
}
export async function xlsxToCsv(input, opts) {
    const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
    if (bytes.byteLength > MAX_XLSX_BYTES) {
        throw new Error("Excel workbook is too large (max 12 MB).");
    }
    const entries = await readZipEntries(bytes);
    const decoder = new TextDecoder("utf-8");
    const sharedBytes = entries.get("xl/sharedStrings.xml");
    const shared = sharedBytes ? parseSharedStrings(decoder.decode(sharedBytes)) : [];
    const stylesBytes = entries.get("xl/styles.xml");
    const styleFormats = parseCellStyleFormats(stylesBytes ? decoder.decode(stylesBytes) : undefined);
    const sheets = resolveWorkbookSheets(entries, decoder);
    if (!sheets.length)
        throw new Error("No worksheet found inside this .xlsx workbook.");
    const picked = (opts?.sheetName ? sheets.find((s) => s.name.toLowerCase() === opts.sheetName.toLowerCase()) : undefined) ??
        (typeof opts?.sheetIndex === "number" ? sheets[opts.sheetIndex] : undefined) ??
        sheets[0];
    const sheetXml = decoder.decode(entries.get(picked.entryPath));
    const rows = parseWorksheetRows(sheetXml, shared, styleFormats);
    if (!rows.length)
        return "";
    const width = rows.reduce((m, r) => Math.max(m, r.length), 0);
    return rows
        .map((r) => {
        const padded = r.length < width ? [...r, ...Array(width - r.length).fill("")] : r;
        return padded.map(escapeCsvCell).join(",");
    })
        .join("\n");
}
