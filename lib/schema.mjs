// Generated from Typesheet core table engine (zero dependencies)
import { evalFormulaAst, validateFormula } from "./formula.mjs";
export { validateFormula };
export const COLUMN_KINDS = ["text", "number", "currency", "percent", "date", "select", "url", "email", "phone", "boolean"];
export const COLUMN_KIND_LABEL = {
    text: "Text",
    number: "Number",
    currency: "Currency",
    percent: "Percent",
    date: "Date",
    select: "Select",
    url: "URL",
    email: "Email",
    phone: "Phone",
    boolean: "Boolean",
};
export const TABLE_LIMITS = {
    columns: 40,
    columnLabel: 48,
    options: 16,
    optionLength: 80,
    patternLength: 120,
    formulaLength: 240,
    textLength: 500,
    urlLength: 1000,
};
/**
 * ReDoS-safe regular expression validator: rejects backreferences, lookbehind,
 * and nested quantifiers (e.g. `(a+)+`, `(.*)*`) that can backtrack exponentially.
 */
export function isSafeRegex(pattern) {
    if (!pattern || pattern.length > TABLE_LIMITS.patternLength)
        return false;
    if (/\\[1-9]|\\k<|\(\?<[=!]/.test(pattern))
        return false;
    let groupHasQuantifier = false;
    const stack = [];
    for (let i = 0; i < pattern.length; i++) {
        const ch = pattern[i];
        if (ch === "\\") {
            i++;
            continue;
        }
        if (ch === "[") {
            i++;
            while (i < pattern.length && pattern[i] !== "]") {
                if (pattern[i] === "\\")
                    i++;
                i++;
            }
            continue;
        }
        if (ch === "(") {
            stack.push(groupHasQuantifier);
            groupHasQuantifier = false;
            continue;
        }
        if (ch === ")") {
            const innerHadQuant = groupHasQuantifier;
            groupHasQuantifier = stack.pop() ?? false;
            const next = pattern[i + 1] ?? "";
            if (innerHadQuant && (next === "+" || next === "*" || next === "?" || next === "{")) {
                return false;
            }
            if (innerHadQuant)
                groupHasQuantifier = true;
            continue;
        }
        if (ch === "+" || ch === "*" || ch === "{") {
            groupHasQuantifier = true;
            const next = pattern[i + 1] ?? "";
            if (next === "+" || next === "*" || next === "{")
                return false;
        }
    }
    try {
        new RegExp(pattern);
        return true;
    }
    catch {
        return false;
    }
}
export function columnKeyFor(label, existing) {
    const base = label
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "_")
        .replace(/^_+|_+$/g, "")
        .slice(0, 32) || "column";
    const taken = new Set(existing.map((c) => c.key));
    if (!taken.has(base))
        return base;
    let i = 2;
    while (taken.has(`${base}_${i}`))
        i++;
    return `${base}_${i}`;
}
export function cleanColumns(raw) {
    if (!Array.isArray(raw))
        return [];
    const draft = [];
    const seen = new Set();
    for (const item of raw) {
        if (draft.length >= TABLE_LIMITS.columns)
            break;
        if (!item || typeof item !== "object")
            continue;
        const r = item;
        const label = typeof r.label === "string"
            ? r.label.replace(/\0/g, "").trim().replace(/\s+/g, " ").slice(0, TABLE_LIMITS.columnLabel)
            : "";
        const kind = typeof r.kind === "string" && COLUMN_KINDS.includes(r.kind) ? r.kind : null;
        if (!label || !kind)
            continue;
        const rawKey = typeof r.key === "string" && /^[a-z][a-z0-9_]{0,39}$/.test(r.key.trim()) ? r.key.trim() : columnKeyFor(label, draft);
        if (seen.has(rawKey))
            continue;
        seen.add(rawKey);
        const options = kind === "select" && Array.isArray(r.options)
            ? Array.from(new Set(r.options
                .filter((o) => typeof o === "string")
                .map((o) => o.replace(/\0/g, "").trim().slice(0, TABLE_LIMITS.optionLength))
                .filter(Boolean))).slice(0, TABLE_LIMITS.options)
            : undefined;
        if (kind === "select" && (!options || options.length === 0))
            continue;
        const supportsMinMax = kind === "number" || kind === "currency" || kind === "percent" || kind === "text";
        const minVal = supportsMinMax && typeof r.min === "number" && Number.isFinite(r.min) ? r.min : undefined;
        const maxVal = supportsMinMax && typeof r.max === "number" && Number.isFinite(r.max) && (minVal === undefined || r.max >= minVal)
            ? r.max
            : undefined;
        const patternVal = kind === "text" && typeof r.pattern === "string" && isSafeRegex(r.pattern.trim()) ? r.pattern.trim() : undefined;
        const rawFormula = typeof r.formula === "string" && r.formula.trim()
            ? r.formula.replace(/\0/g, "").trim().slice(0, TABLE_LIMITS.formulaLength)
            : undefined;
        const col = {
            key: rawKey,
            label,
            kind,
            ...(!rawFormula && r.required === true ? { required: true } : {}),
            ...(!rawFormula && r.unique === true ? { unique: true } : {}),
            ...(options ? { options } : {}),
            ...(kind === "currency" && typeof r.currency === "string" && /^[A-Z]{3}$/.test(r.currency) ? { currency: r.currency } : {}),
            ...(minVal !== undefined ? { min: minVal } : {}),
            ...(maxVal !== undefined ? { max: maxVal } : {}),
            ...(patternVal ? { pattern: patternVal } : {}),
            ...(r.defaultValue !== undefined ? { rawDefault: r.defaultValue } : {}),
            ...(rawFormula ? { rawFormula } : {}),
        };
        draft.push(col);
    }
    const allKeys = new Set(draft.map((c) => c.key));
    const formulaDeps = new Map();
    for (const col of draft) {
        if (col.rawFormula) {
            const checked = validateFormula(col.rawFormula, allKeys, col.key);
            if (checked.ok) {
                col.formula = checked.normalized;
                formulaDeps.set(col.key, checked.deps);
            }
        }
        if (!col.formula && col.rawDefault !== undefined && col.rawDefault !== null && col.rawDefault !== "") {
            const dv = validateCell({ ...col, required: false }, col.rawDefault);
            if (dv.ok && dv.value !== null) {
                col.defaultValue = dv.value;
            }
        }
        delete col.rawDefault;
        delete col.rawFormula;
    }
    // Drop formulas participating in a dependency cycle
    if (formulaDeps.size > 0) {
        const hasCycle = (start) => {
            const visiting = new Set();
            const visited = new Set();
            const dfs = (k) => {
                if (visiting.has(k))
                    return true;
                if (visited.has(k))
                    return false;
                visiting.add(k);
                for (const dep of formulaDeps.get(k) ?? []) {
                    if (formulaDeps.has(dep) && dfs(dep))
                        return true;
                }
                visiting.delete(k);
                visited.add(k);
                return false;
            };
            return dfs(start);
        };
        for (const col of draft) {
            if (col.formula && hasCycle(col.key)) {
                delete col.formula;
            }
        }
    }
    return draft;
}
function unwrapAccountingNegative(s) {
    const m = s.match(/^\(\s*(.+?)\s*\)$/);
    return m ? { text: m[1], negative: true } : { text: s, negative: false };
}
function isRealCalendarDate(y, m, d) {
    if (m < 1 || m > 12 || d < 1 || d > 31)
        return false;
    const dt = new Date(Date.UTC(y, m - 1, d));
    return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}
function parseDateValue(raw) {
    const s = raw.trim();
    const iso = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
    if (iso) {
        const [y, m, d] = [Number(iso[1]), Number(iso[2]), Number(iso[3])];
        if (!isRealCalendarDate(y, m, d))
            return null;
        return `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    }
    const us = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})$/);
    if (us) {
        const m = Number(us[1]);
        const d = Number(us[2]);
        const rawY = Number(us[3]);
        const y = us[3].length === 2 ? (rawY >= 70 ? 1900 + rawY : 2000 + rawY) : rawY;
        if (!isRealCalendarDate(y, m, d))
            return null;
        return `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    }
    const deOrdinal = s.replace(/\b(\d{1,2})(st|nd|rd|th)\b/gi, "$1");
    const parsed = new Date(deOrdinal);
    if (Number.isNaN(parsed.getTime()))
        return null;
    return parsed.toISOString().slice(0, 10);
}
const normalizeOption = (s) => s.trim().toLowerCase().replace(/[\s_-]+/g, " ");
function checkNumericBounds(col, n) {
    if (typeof col.min === "number" && n < col.min) {
        return { ok: false, finding: `${col.label} must be at least ${col.min}.` };
    }
    if (typeof col.max === "number" && n > col.max) {
        return { ok: false, finding: `${col.label} must be at most ${col.max}.` };
    }
    return { ok: true, value: n };
}
export function validateCell(col, rawInput) {
    const raw = typeof rawInput === "string" ? rawInput.replace(/\0/g, "") : rawInput;
    if (raw === null || raw === undefined || raw === "") {
        if (col.defaultValue !== undefined && col.defaultValue !== null) {
            return { ok: true, value: col.defaultValue };
        }
        if (col.required && !col.formula)
            return { ok: false, finding: `${col.label} is required.` };
        return { ok: true, value: null };
    }
    switch (col.kind) {
        case "text": {
            const s = String(raw).replace(/\0/g, "").trim();
            if (!s) {
                if (col.defaultValue !== undefined && col.defaultValue !== null)
                    return { ok: true, value: col.defaultValue };
                return col.required && !col.formula ? { ok: false, finding: `${col.label} is required.` } : { ok: true, value: null };
            }
            const sliced = s.slice(0, TABLE_LIMITS.textLength);
            if (typeof col.min === "number" && sliced.length < col.min) {
                return { ok: false, finding: `${col.label} must be at least ${col.min} characters.` };
            }
            if (typeof col.max === "number" && sliced.length > col.max) {
                return { ok: false, finding: `${col.label} must be at most ${col.max} characters.` };
            }
            if (col.pattern && isSafeRegex(col.pattern)) {
                const re = new RegExp(col.pattern);
                if (!re.test(sliced)) {
                    return { ok: false, finding: `${col.label} must match pattern ${col.pattern}.` };
                }
            }
            return { ok: true, value: sliced };
        }
        case "number": {
            let val;
            if (typeof raw === "number") {
                if (!Number.isFinite(raw))
                    return { ok: false, finding: `${col.label} expects a number.` };
                val = raw;
            }
            else {
                const { text, negative } = unwrapAccountingNegative(String(raw).trim());
                const n = Number(text.replace(/,/g, "").trim());
                if (!Number.isFinite(n))
                    return { ok: false, finding: `${col.label} expects a number.` };
                val = negative ? -Math.abs(n) : n;
            }
            return checkNumericBounds(col, val);
        }
        case "currency": {
            let val;
            if (typeof raw === "number") {
                if (!Number.isFinite(raw))
                    return { ok: false, finding: `${col.label} expects a currency amount.` };
                val = Math.round(raw * 100) / 100;
            }
            else {
                const { text, negative } = unwrapAccountingNegative(String(raw).trim());
                const cleaned = text.replace(/[$€£¥,\s]/g, "").trim();
                const short = cleaned.match(/^([+-]?\d+(?:\.\d+)?)([kmb])$/i);
                const n = short
                    ? Number(short[1]) * ({ k: 1e3, m: 1e6, b: 1e9 }[short[2].toLowerCase()] ?? 1)
                    : Number(cleaned);
                if (!Number.isFinite(n))
                    return { ok: false, finding: `${col.label} expects a currency amount.` };
                const signed = negative ? -Math.abs(n) : n;
                val = Math.round(signed * 100) / 100;
            }
            return checkNumericBounds(col, val);
        }
        case "percent": {
            let val;
            if (typeof raw === "number") {
                if (!Number.isFinite(raw))
                    return { ok: false, finding: `${col.label} expects a percentage.` };
                val = Math.round(raw * 100) / 100;
            }
            else {
                const { text, negative } = unwrapAccountingNegative(String(raw).trim());
                const cleaned = text.replace(/[%\s,]/g, "").trim();
                const n = Number(cleaned);
                if (!Number.isFinite(n))
                    return { ok: false, finding: `${col.label} expects a percentage.` };
                const signed = negative ? -Math.abs(n) : n;
                val = Math.round(signed * 100) / 100;
            }
            return checkNumericBounds(col, val);
        }
        case "date": {
            const iso = parseDateValue(String(raw));
            if (!iso)
                return { ok: false, finding: `${col.label} expects a real date (YYYY-MM-DD).` };
            return { ok: true, value: iso };
        }
        case "select": {
            const s = normalizeOption(String(raw));
            const match = (col.options ?? []).find((o) => normalizeOption(o) === s);
            if (!match)
                return { ok: false, finding: `${col.label} must be one of: ${(col.options ?? []).join(", ")}.` };
            return { ok: true, value: match };
        }
        case "url": {
            const s = String(raw).trim().slice(0, TABLE_LIMITS.urlLength);
            try {
                const u = new URL(s.startsWith("http://") || s.startsWith("https://") ? s : `https://${s}`);
                if (u.protocol !== "http:" && u.protocol !== "https:")
                    return { ok: false, finding: `${col.label} expects an http or https URL.` };
                return { ok: true, value: u.toString() };
            }
            catch {
                return { ok: false, finding: `${col.label} expects a valid URL.` };
            }
        }
        case "email": {
            const s = String(raw).trim().toLowerCase();
            if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s)) {
                return { ok: false, finding: `${col.label} expects a valid email address.` };
            }
            return { ok: true, value: s };
        }
        case "phone": {
            const s = String(raw).trim();
            if (/[a-z]/i.test(s.replace(/\b(?:ext|x)\s*\d+$/i, ""))) {
                return { ok: false, finding: `${col.label} expects a phone number.` };
            }
            const hasPlus = s.startsWith("+");
            const digits = s.replace(/\D/g, "");
            if (digits.length < 7 || digits.length > 15) {
                return { ok: false, finding: `${col.label} expects a phone number (7–15 digits).` };
            }
            if (digits.length === 10) {
                return { ok: true, value: `+1 (${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}` };
            }
            if (digits.length === 11 && digits.startsWith("1")) {
                return { ok: true, value: `+1 (${digits.slice(1, 4)}) ${digits.slice(4, 7)}-${digits.slice(7)}` };
            }
            return { ok: true, value: `${hasPlus ? "+" : ""}${digits}` };
        }
        case "boolean": {
            if (typeof raw === "boolean")
                return { ok: true, value: raw };
            const s = String(raw).trim().toLowerCase();
            if (["true", "yes", "1", "y"].includes(s))
                return { ok: true, value: true };
            if (["false", "no", "0", "n"].includes(s))
                return { ok: true, value: false };
            return { ok: false, finding: `${col.label} expects true or false.` };
        }
    }
}
export function applyRowFormulas(columns, data) {
    const formulaCols = columns.filter((c) => Boolean(c.formula));
    if (!formulaCols.length)
        return data;
    const out = { ...data };
    const parsed = new Map();
    for (const col of formulaCols) {
        const v = validateFormula(col.formula);
        if (v.ok)
            parsed.set(col.key, { col, ast: v.ast, deps: v.deps });
    }
    const done = new Set();
    const visiting = new Set();
    const compute = (key) => {
        if (done.has(key) || visiting.has(key))
            return;
        const item = parsed.get(key);
        if (!item)
            return;
        visiting.add(key);
        for (const dep of item.deps) {
            if (parsed.has(dep))
                compute(dep);
        }
        visiting.delete(key);
        const rawVal = evalFormulaAst(item.ast, out);
        if (rawVal === null || rawVal === undefined || rawVal === "") {
            out[key] = null;
        }
        else {
            const coerced = validateCell({ ...item.col, required: false, formula: undefined, min: undefined, max: undefined, pattern: undefined }, rawVal);
            out[key] = coerced.ok ? coerced.value : null;
        }
        done.add(key);
    };
    for (const key of parsed.keys())
        compute(key);
    return out;
}
export function uniqueKeyOf(value) {
    if (value === null || value === undefined || value === "")
        return null;
    if (typeof value === "string")
        return value.trim().toLowerCase();
    return String(value);
}
export function checkUniqueViolations(columns, candidate, existingRows, excludeRowId) {
    const uniqueCols = columns.filter((c) => c.unique && !c.formula);
    if (!uniqueCols.length || !existingRows.length)
        return {};
    const findings = {};
    for (const col of uniqueCols) {
        const target = uniqueKeyOf(candidate[col.key]);
        if (target === null)
            continue;
        const clash = existingRows.some((r) => (excludeRowId && r.id === excludeRowId ? false : uniqueKeyOf(r.data[col.key]) === target));
        if (clash) {
            findings[col.key] = `${col.label} "${String(candidate[col.key])}" already exists (must be unique).`;
        }
    }
    return findings;
}
export function validateRow(columns, raw, opts = {}) {
    const data = {};
    const findings = {};
    for (const col of columns) {
        if (col.formula)
            continue;
        if (opts.partial && !(col.key in raw))
            continue;
        const res = validateCell(col, raw[col.key]);
        if (res.ok)
            data[col.key] = res.value;
        else
            findings[col.key] = res.finding;
    }
    if (Object.keys(findings).length)
        return { ok: false, findings };
    const mergedForCompute = opts.partial && opts.baseRow ? { ...opts.baseRow, ...data } : data;
    const withFormulas = applyRowFormulas(columns, mergedForCompute);
    const finalData = opts.partial
        ? {
            ...data,
            ...Object.fromEntries(columns.filter((c) => c.formula).map((c) => [c.key, withFormulas[c.key] ?? null])),
        }
        : withFormulas;
    if (opts.existingRows?.length) {
        const checkTarget = opts.partial && opts.baseRow ? { ...opts.baseRow, ...finalData } : finalData;
        const uniqFindings = checkUniqueViolations(columns, checkTarget, opts.existingRows, opts.excludeRowId);
        if (Object.keys(uniqFindings).length) {
            return { ok: false, findings: uniqFindings };
        }
    }
    return { ok: true, data: finalData };
}
/**
 * Generates a valid starter row data object that satisfies required columns
 * so "Add row" in the grid creates a usable row immediately without 400 errors.
 */
export function buildStarterRowData(columns, rowIndex = 1, existingRows = []) {
    const draft = {};
    const existingValues = (key) => new Set(existingRows.map((r) => uniqueKeyOf(r.data[key])).filter(Boolean));
    for (const col of columns) {
        if (col.formula)
            continue;
        if (col.defaultValue !== undefined && col.defaultValue !== null) {
            draft[col.key] = col.defaultValue;
            continue;
        }
        if (!col.required) {
            draft[col.key] = null;
            continue;
        }
        const taken = col.unique ? existingValues(col.key) : null;
        switch (col.kind) {
            case "text": {
                const makeCandidate = (idx) => {
                    if (col.pattern && isSafeRegex(col.pattern)) {
                        const idMatch = /^\^([A-Za-z0-9_-]+)(?:\[0-9\]|\\d)\{(\d{1,2})\}\$$/.exec(col.pattern);
                        if (idMatch) {
                            return `${idMatch[1]}${String(idx).padStart(Number(idMatch[2]), "0")}`;
                        }
                    }
                    return idx === rowIndex ? `New ${col.label.toLowerCase()}` : `New ${col.label.toLowerCase()} ${idx}`;
                };
                let n = rowIndex;
                let candidate = makeCandidate(n);
                if (taken) {
                    while (taken.has(candidate.toLowerCase())) {
                        n++;
                        candidate = makeCandidate(n);
                    }
                }
                draft[col.key] = candidate;
                break;
            }
            case "number":
            case "currency":
            case "percent": {
                const base = typeof col.min === "number" ? col.min : 0;
                let val = base;
                if (taken) {
                    while (taken.has(String(val)))
                        val++;
                }
                draft[col.key] = val;
                break;
            }
            case "boolean":
                draft[col.key] = false;
                break;
            case "date":
                draft[col.key] = new Date().toISOString().slice(0, 10);
                break;
            case "select":
                draft[col.key] = col.options?.[0] ?? null;
                break;
            case "email": {
                let n = rowIndex;
                let candidate = `contact${n > 1 ? n : ""}@example.com`;
                if (taken) {
                    while (taken.has(candidate)) {
                        n++;
                        candidate = `contact${n}@example.com`;
                    }
                }
                draft[col.key] = candidate;
                break;
            }
            case "phone": {
                const tail = String(1000 + (rowIndex % 8999)).slice(0, 4);
                draft[col.key] = `+1 (555) 010-${tail}`;
                break;
            }
            case "url":
                draft[col.key] = `https://example.com/${rowIndex}`;
                break;
        }
    }
    return applyRowFormulas(columns, draft);
}
const numberFmt = new Intl.NumberFormat("en-US");
const currencyFmts = new Map();
function currencyFmt(currency, compact) {
    const key = `${currency}:${compact ? 0 : 2}`;
    let fmt = currencyFmts.get(key);
    if (!fmt) {
        fmt = new Intl.NumberFormat("en-US", {
            style: "currency",
            currency,
            maximumFractionDigits: compact ? 0 : 2,
        });
        currencyFmts.set(key, fmt);
    }
    return fmt;
}
export function formatCell(col, value) {
    if (value === null || value === undefined || value === "")
        return "";
    switch (col.kind) {
        case "currency": {
            const n = Number(value);
            if (!Number.isFinite(n))
                return String(value);
            return currencyFmt(col.currency ?? "USD", Math.abs(n) >= 1000).format(n);
        }
        case "percent": {
            const n = Number(value);
            return Number.isFinite(n) ? `${n}%` : String(value);
        }
        case "number": {
            const n = Number(value);
            return Number.isFinite(n) ? numberFmt.format(n) : String(value);
        }
        case "boolean":
            return value ? "Yes" : "No";
        case "url":
            return String(value).replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "");
        default:
            return String(value);
    }
}
export function cleanCitations(columns, raw) {
    if (!raw || typeof raw !== "object")
        return {};
    const validKeys = new Set(columns.map((c) => c.key));
    const out = {};
    for (const [k, v] of Object.entries(raw)) {
        if (!validKeys.has(k) || !v || typeof v !== "object")
            continue;
        const c = v;
        const source = typeof c.source === "string" ? c.source.replace(/\0/g, "").trim().slice(0, 140) : "";
        if (!source)
            continue;
        const quote = typeof c.quote === "string" ? c.quote.replace(/\0/g, "").trim().slice(0, 320) : "";
        const url = typeof c.url === "string" ? c.url.replace(/\0/g, "").trim().slice(0, 500) : "";
        out[k] = {
            source,
            ...(quote ? { quote } : {}),
            ...(typeof c.page === "number" && Number.isInteger(c.page) && c.page > 0 ? { page: c.page } : {}),
            ...(url && /^https?:\/\//.test(url) ? { url } : {}),
        };
    }
    return out;
}
const pascalCase = (name) => name
    .replace(/[^a-zA-Z0-9]+/g, " ")
    .trim()
    .split(/\s+/)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join("") || "TypesheetRow";
const safeJsDoc = (s) => s.replace(/\*\//g, "*\\/").replace(/[\r\n]+/g, " ");
function columnConstraintSummary(c) {
    const parts = [];
    if (c.required)
        parts.push("required");
    if (c.unique)
        parts.push("unique");
    if (typeof c.min === "number")
        parts.push(`min: ${c.min}`);
    if (typeof c.max === "number")
        parts.push(`max: ${c.max}`);
    if (c.pattern)
        parts.push(`pattern: ${c.pattern}`);
    if (c.formula)
        parts.push(`computed: =${c.formula}`);
    return parts.length ? ` — ${parts.join(", ")}` : "";
}
export function toTypeScript(name, columns) {
    const typeName = `${pascalCase(name)}Row`;
    const fields = columns.map((c) => {
        let tsType = "string";
        if (c.kind === "number" || c.kind === "currency" || c.kind === "percent")
            tsType = "number";
        else if (c.kind === "boolean")
            tsType = "boolean";
        else if (c.kind === "select" && c.options?.length)
            tsType = c.options.map((o) => JSON.stringify(o)).join(" | ");
        const nullable = c.required ? "" : " | null";
        const ro = c.formula ? "readonly " : "";
        const doc = safeJsDoc(`${c.label} (${COLUMN_KIND_LABEL[c.kind]})${columnConstraintSummary(c)}`);
        return `  /** ${doc} */\n  ${ro}${c.key}: ${tsType}${nullable}`;
    });
    return `// Generated by Typesheet\nexport interface ${typeName} {\n${fields.join("\n")}\n}\n`;
}
export function toAgentPrompt(name, slug, columns) {
    const schemaLines = columns
        .map((c) => {
        const extra = c.kind === "select" && c.options?.length ? ` (${c.options.join(" | ")})` : "";
        const flags = [
            c.required ? "required" : null,
            c.unique ? "unique" : null,
            typeof c.min === "number" ? `min ${c.min}` : null,
            typeof c.max === "number" ? `max ${c.max}` : null,
            c.pattern ? `regex /${c.pattern}/` : null,
            c.formula ? `computed =${c.formula}` : null,
        ].filter(Boolean);
        return `- ${c.key} (${COLUMN_KIND_LABEL[c.kind]}${extra}${flags.length ? `, ${flags.join(", ")}` : ""})`;
    })
        .join("\n");
    return [
        `Connect to the Typesheet MCP server at https://typesheet.com/mcp/tables and onboard onto the "${name}" sheet (slug: "${slug}").`,
        "",
        "Strict column schema:",
        schemaLines,
        "",
        "Rules:",
        "1. Call get_table or query_rows before proposing changes so you have the latest schema, filters, aggregations, and row IDs.",
        "2. Use propose_row (or propose_rows for batches up to 50 rows, or propose_update for existing row IDs) with per-cell source citations (document name, page, verbatim quote) so an operator can review and approve every diff.",
        "3. Call export_types (ts, zod, json, sql, py, or csv) whenever you need code contracts from this sheet.",
    ].join("\n");
}
export function toJsonSchema(name, columns) {
    const properties = {};
    const required = [];
    for (const c of columns) {
        const baseType = c.kind === "number" || c.kind === "currency" || c.kind === "percent"
            ? "number"
            : c.kind === "boolean"
                ? "boolean"
                : "string";
        const prop = {
            type: c.required ? baseType : [baseType, "null"],
            description: `${c.label} (${COLUMN_KIND_LABEL[c.kind]})${columnConstraintSummary(c)}`,
        };
        if (c.kind === "select" && c.options?.length)
            prop.enum = c.required ? c.options : [...c.options, null];
        if (c.kind === "date")
            prop.format = "date";
        if (c.kind === "url")
            prop.format = "uri";
        if (c.kind === "email")
            prop.format = "email";
        if (baseType === "number") {
            if (typeof c.min === "number")
                prop.minimum = c.min;
            if (typeof c.max === "number")
                prop.maximum = c.max;
        }
        else if (c.kind === "text") {
            if (typeof c.min === "number")
                prop.minLength = c.min;
            if (typeof c.max === "number")
                prop.maxLength = c.max;
            if (c.pattern)
                prop.pattern = c.pattern;
        }
        if (c.defaultValue !== undefined && c.defaultValue !== null)
            prop.default = c.defaultValue;
        if (c.formula)
            prop.readOnly = true;
        properties[c.key] = prop;
        if (c.required)
            required.push(c.key);
    }
    return {
        $schema: "https://json-schema.org/draft/2020-12/schema",
        title: name || "Typesheet",
        type: "object",
        properties,
        required,
        additionalProperties: false,
    };
}
const FORMULA_LEAD = /^[=+\-@\t\r]/;
const csvCell = (v) => {
    if (v === null || v === undefined)
        return "";
    const raw = String(v);
    const s = typeof v === "string" && FORMULA_LEAD.test(raw) ? `'${raw}` : raw;
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
export function toZod(name, columns) {
    const baseName = pascalCase(name);
    const fields = columns.map((c) => {
        let zodType = "z.string()";
        if (c.kind === "text") {
            const minLen = typeof c.min === "number" ? c.min : c.required ? 1 : undefined;
            if (minLen !== undefined)
                zodType += `.min(${minLen})`;
            if (typeof c.max === "number")
                zodType += `.max(${c.max})`;
            if (c.pattern)
                zodType += `.regex(new RegExp(${JSON.stringify(c.pattern)}))`;
        }
        else if (c.kind === "number" || c.kind === "currency" || c.kind === "percent") {
            zodType = "z.number()";
            if (typeof c.min === "number")
                zodType += `.min(${c.min})`;
            if (typeof c.max === "number")
                zodType += `.max(${c.max})`;
        }
        else if (c.kind === "boolean")
            zodType = "z.boolean()";
        else if (c.kind === "date")
            zodType = "z.string().date()";
        else if (c.kind === "url")
            zodType = "z.string().url()";
        else if (c.kind === "email")
            zodType = "z.string().email()";
        else if (c.kind === "phone")
            zodType = "z.string().min(7)";
        else if (c.kind === "select" && c.options?.length)
            zodType = `z.enum([${c.options.map((o) => JSON.stringify(o)).join(", ")}])`;
        const nullable = c.required ? "" : ".nullable()";
        const def = c.defaultValue !== undefined && c.defaultValue !== null ? `.default(${JSON.stringify(c.defaultValue)})` : "";
        return `  ${c.key}: ${zodType}${nullable}${def},`;
    });
    return [
        "// Generated by Typesheet",
        'import { z } from "zod"',
        "",
        `export const ${baseName}Schema = z.object({`,
        ...fields,
        "})",
        "",
        `export type ${baseName}Row = z.infer<typeof ${baseName}Schema>`,
        "",
    ].join("\n");
}
export function toSql(name, columns) {
    const tableIdent = name
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "_")
        .replace(/^_+|_+$/g, "")
        .slice(0, 48) || "typesheet_rows";
    const sqlLit = (v) => {
        if (v === null)
            return "NULL";
        if (typeof v === "boolean")
            return v ? "TRUE" : "FALSE";
        if (typeof v === "number")
            return String(v);
        return `'${String(v).replace(/'/g, "''")}'`;
    };
    const lines = columns.map((c) => {
        let sqlType = "text";
        if (c.kind === "currency" || c.kind === "percent")
            sqlType = "numeric(18, 2)";
        else if (c.kind === "number")
            sqlType = "double precision";
        else if (c.kind === "boolean")
            sqlType = "boolean";
        else if (c.kind === "date")
            sqlType = "date";
        const mods = [sqlType];
        if (c.required)
            mods.push("not null");
        if (c.unique)
            mods.push("unique");
        if (c.defaultValue !== undefined && c.defaultValue !== null && !c.formula) {
            mods.push(`default ${sqlLit(c.defaultValue)}`);
        }
        const checks = [];
        if (c.kind === "select" && c.options?.length) {
            checks.push(`"${c.key}" in (${c.options.map((o) => sqlLit(o)).join(", ")})`);
        }
        if (c.kind === "number" || c.kind === "currency" || c.kind === "percent") {
            if (typeof c.min === "number")
                checks.push(`"${c.key}" >= ${c.min}`);
            if (typeof c.max === "number")
                checks.push(`"${c.key}" <= ${c.max}`);
        }
        else if (c.kind === "text") {
            if (typeof c.min === "number")
                checks.push(`char_length("${c.key}") >= ${c.min}`);
            if (typeof c.max === "number")
                checks.push(`char_length("${c.key}") <= ${c.max}`);
            if (c.pattern)
                checks.push(`"${c.key}" ~ ${sqlLit(c.pattern)}`);
        }
        if (checks.length)
            mods.push(`check (${checks.join(" and ")})`);
        const comment = c.formula ? ` -- computed: =${c.formula.replace(/[\r\n]+/g, " ")}` : "";
        return `  "${c.key}" ${mods.join(" ")},${comment}`;
    });
    return [
        `-- Generated by Typesheet (${name.replace(/[\r\n]+/g, " ")})`,
        `create table if not exists "${tableIdent}" (`,
        '  "id" text primary key,',
        ...lines,
        '  "created_at" timestamptz not null default now()',
        ");",
        "",
    ].join("\n");
}
export function toPydantic(name, columns) {
    const className = `${pascalCase(name)}Row`;
    const needsLiteral = columns.some((c) => c.kind === "select" && c.options?.length);
    const needsDate = columns.some((c) => c.kind === "date");
    const imports = [
        "# Generated by Typesheet",
        "from __future__ import annotations",
        ...(needsDate ? ["from datetime import date"] : []),
        ...(needsLiteral ? ["from typing import Literal"] : []),
        "from pydantic import BaseModel, Field",
        "",
        `class ${className}(BaseModel):`,
    ];
    if (columns.length === 0) {
        return [...imports, "    pass", ""].join("\n");
    }
    const pyLit = (v) => {
        if (v === null)
            return "None";
        if (typeof v === "boolean")
            return v ? "True" : "False";
        if (typeof v === "number")
            return String(v);
        return JSON.stringify(v);
    };
    const fields = columns.map((c) => {
        let pyType = "str";
        if (c.kind === "number" || c.kind === "currency" || c.kind === "percent")
            pyType = "float";
        else if (c.kind === "boolean")
            pyType = "bool";
        else if (c.kind === "date")
            pyType = "date";
        else if (c.kind === "select" && c.options?.length) {
            pyType = `Literal[${c.options.map((o) => JSON.stringify(o)).join(", ")}]`;
        }
        const annotated = c.required ? pyType : `${pyType} | None`;
        const fieldArgs = [];
        if (c.defaultValue !== undefined && c.defaultValue !== null)
            fieldArgs.push(`default=${pyLit(c.defaultValue)}`);
        else if (!c.required)
            fieldArgs.push("default=None");
        else
            fieldArgs.push("...");
        if (c.kind === "number" || c.kind === "currency" || c.kind === "percent") {
            if (typeof c.min === "number")
                fieldArgs.push(`ge=${c.min}`);
            if (typeof c.max === "number")
                fieldArgs.push(`le=${c.max}`);
        }
        else if (c.kind === "text") {
            if (typeof c.min === "number")
                fieldArgs.push(`min_length=${c.min}`);
            else if (c.required)
                fieldArgs.push("min_length=1");
            if (typeof c.max === "number")
                fieldArgs.push(`max_length=${c.max}`);
            if (c.pattern)
                fieldArgs.push(`pattern=${JSON.stringify(c.pattern)}`);
        }
        fieldArgs.push(`description=${JSON.stringify(`${c.label}${columnConstraintSummary(c)}`)}`);
        return `    ${c.key}: ${annotated} = Field(${fieldArgs.join(", ")})`;
    });
    return [...imports, ...fields, ""].join("\n");
}
export function toCsv(columns, rows) {
    const header = columns.map((c) => csvCell(c.label)).join(",");
    const body = rows.map((r) => {
        const computed = applyRowFormulas(columns, r);
        return columns.map((c) => csvCell(computed[c.key])).join(",");
    });
    return [header, ...body].join("\n");
}
export function toMarkdownSheet(name, description, columns, rows) {
    const escMd = (s) => s.replace(/\|/g, "\\|").replace(/[\r\n]+/g, " ").trim();
    const schemaLines = columns.map((c) => {
        const kind = c.formula ? `Formula (=${c.formula})` : COLUMN_KIND_LABEL[c.kind];
        const req = c.required ? ", required" : "";
        const uniq = c.unique ? ", unique" : "";
        return `- **${escMd(c.label)}** (\`${c.key}\`): ${kind}${req}${uniq}`;
    });
    const head = `| ${columns.map((c) => escMd(c.label)).join(" | ")} |`;
    const sep = `| ${columns.map(() => "---").join(" | ")} |`;
    const tableRows = rows.slice(0, 200).map((r) => {
        const computed = applyRowFormulas(columns, r.data);
        const cells = columns.map((c) => {
            const formatted = formatCell(c, computed[c.key]);
            const cite = r.citations?.[c.key];
            const suffix = cite ? ` [${escMd(cite.source)}${cite.page ? ` p.${cite.page}` : ""}]` : "";
            return escMd(`${formatted || "—"}${suffix}`);
        });
        return `| ${cells.join(" | ")} |`;
    });
    return [
        `# ${name.replace(/[\r\n]+/g, " ").trim() || "Published sheet"}`,
        ...(description ? ["", description.replace(/[\r\n]+/g, " ").trim()] : []),
        "",
        "## Schema",
        "",
        ...schemaLines,
        "",
        `## Rows (${rows.length})`,
        "",
        ...(columns.length > 0 ? [head, sep, ...tableRows] : ["No columns defined."]),
    ].join("\n");
}
export function summarizeColumn(col, rows) {
    const total = rows.length;
    let filled = 0;
    const nums = [];
    const strs = [];
    for (const r of rows) {
        const v = r[col.key];
        if (v === null || v === undefined || v === "")
            continue;
        if (col.kind === "boolean") {
            if (v === true)
                filled++;
            continue;
        }
        filled++;
        if (col.kind === "number" || col.kind === "currency" || col.kind === "percent") {
            const n = Number(v);
            if (Number.isFinite(n))
                nums.push(n);
        }
        else if (col.kind === "date") {
            strs.push(String(v));
        }
    }
    const base = {
        column: col.key,
        kind: col.kind,
        count: total,
        filled,
        empty: Math.max(0, total - filled),
        filledPct: total > 0 ? Math.round((filled / total) * 1000) / 10 : 0,
    };
    if (nums.length > 0) {
        const sum = Math.round(nums.reduce((a, b) => a + b, 0) * 100) / 100;
        base.sum = sum;
        base.avg = Math.round((sum / nums.length) * 100) / 100;
        base.min = Math.min(...nums);
        base.max = Math.max(...nums);
    }
    else if (strs.length > 0) {
        const sorted = [...strs].sort();
        base.min = sorted[0];
        base.max = sorted[sorted.length - 1];
    }
    return base;
}
export function matchesRowFilters(columns, row, filters) {
    for (const f of filters) {
        const col = columns.find((c) => c.key === f.column);
        if (!col)
            continue;
        const op = f.op ?? "eq";
        const cell = row[col.key];
        const isEmpty = cell === null || cell === undefined || cell === "";
        if (op === "empty") {
            if (!isEmpty)
                return false;
            continue;
        }
        if (op === "not_empty") {
            if (isEmpty)
                return false;
            continue;
        }
        if (isEmpty)
            return false;
        if (op === "contains") {
            const needle = String(f.value ?? "").toLowerCase();
            const hay = `${String(cell)} ${formatCell(col, cell)}`.toLowerCase();
            if (!hay.includes(needle))
                return false;
            continue;
        }
        const isNumeric = col.kind === "number" || col.kind === "currency" || col.kind === "percent";
        if (isNumeric) {
            const a = Number(cell);
            const b = Number(f.value);
            if (!Number.isFinite(a) || !Number.isFinite(b))
                return false;
            if (op === "eq" && a !== b)
                return false;
            if (op === "neq" && a === b)
                return false;
            if (op === "gt" && !(a > b))
                return false;
            if (op === "gte" && !(a >= b))
                return false;
            if (op === "lt" && !(a < b))
                return false;
            if (op === "lte" && !(a <= b))
                return false;
            continue;
        }
        if (col.kind === "boolean") {
            const want = typeof f.value === "boolean" ? f.value : ["true", "yes", "1"].includes(String(f.value ?? "").toLowerCase());
            const eq = Boolean(cell) === want;
            if (op === "eq" && !eq)
                return false;
            if (op === "neq" && eq)
                return false;
            continue;
        }
        const aStr = String(cell).toLowerCase();
        const bStr = String(f.value ?? "").toLowerCase();
        if (op === "eq" && aStr !== bStr)
            return false;
        if (op === "neq" && aStr === bStr)
            return false;
        if (op === "gt" && !(aStr > bStr))
            return false;
        if (op === "gte" && !(aStr >= bStr))
            return false;
        if (op === "lt" && !(aStr < bStr))
            return false;
        if (op === "lte" && !(aStr <= bStr))
            return false;
    }
    return true;
}
const MAX_CSV_CHARS = 8 * 1024 * 1024;
const MAX_CSV_ROWS = 10_050;
const MAX_CSV_COLS = 128;
export function parseDelimited(text, delimiter = ",") {
    const bounded = text.length > MAX_CSV_CHARS ? text.slice(0, MAX_CSV_CHARS) : text;
    const rows = [];
    let row = [];
    let field = "";
    let inQuotes = false;
    for (let i = 0; i < bounded.length && rows.length < MAX_CSV_ROWS; i++) {
        const ch = bounded[i];
        if (ch === "\0")
            continue;
        if (inQuotes) {
            if (ch === '"') {
                if (bounded[i + 1] === '"') {
                    field += '"';
                    i++;
                }
                else {
                    inQuotes = false;
                }
            }
            else {
                field += ch;
            }
        }
        else if (ch === '"') {
            inQuotes = true;
        }
        else if (ch === delimiter) {
            if (row.length < MAX_CSV_COLS)
                row.push(field.trim());
            field = "";
        }
        else if (ch === "\r" || ch === "\n") {
            if (ch === "\r" && bounded[i + 1] === "\n")
                i++;
            if (row.length < MAX_CSV_COLS)
                row.push(field.trim());
            if (row.some((cell) => cell !== ""))
                rows.push(row);
            row = [];
            field = "";
        }
        else {
            field += ch;
        }
    }
    if (rows.length < MAX_CSV_ROWS) {
        if (row.length < MAX_CSV_COLS)
            row.push(field.trim());
        if (row.some((cell) => cell !== ""))
            rows.push(row);
    }
    return rows;
}
function detectDelimiter(text) {
    const sample = text.slice(0, 65_536).split(/\r?\n/).filter((l) => l.trim().length > 0).slice(0, 5);
    const count = (ch) => sample.reduce((sum, l) => sum + (l.split(ch).length - 1), 0);
    const tabs = count("\t");
    const commas = count(",");
    const semis = count(";");
    if (tabs > commas && tabs >= semis)
        return "\t";
    if (semis > commas && semis > tabs)
        return ";";
    return ",";
}
const normalizeHeader = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
function scoreHeaderRow(row, columns) {
    const used = new Set();
    let matches = 0;
    for (const h of row) {
        const norm = normalizeHeader(h);
        if (!norm)
            continue;
        const hit = columns.find((c) => !c.formula && !used.has(c.key) && (normalizeHeader(c.label) === norm || normalizeHeader(c.key) === norm)) ??
            columns.find((c) => !c.formula && !used.has(c.key) && norm.length >= 3 && (normalizeHeader(c.label).includes(norm) || norm.includes(normalizeHeader(c.label))));
        if (hit) {
            used.add(hit.key);
            matches++;
        }
    }
    return matches;
}
function rowFingerprint(columns, data) {
    const inputCols = columns.filter((c) => !c.formula);
    const req = inputCols.filter((c) => c.required);
    const keys = req.length ? req : inputCols;
    return keys.map((c) => String(data[c.key] ?? "").trim().toLowerCase()).join("\u001f");
}
export function validateJsonImport(columns, text, source = "Imported JSON", mapping = {}, opts = {}) {
    const inputColumns = columns.filter((c) => !c.formula);
    const empty = {
        headerRowIndex: 1,
        mappedHeaders: [],
        unmappedHeaders: [],
        headerSamples: {},
        missingRequiredColumns: inputColumns.filter((c) => c.required),
        duplicateCount: 0,
        validRows: [],
        rejectedRows: [],
    };
    const trimmed = (text.length > MAX_CSV_CHARS ? text.slice(0, MAX_CSV_CHARS) : text).replace(/^\uFEFF/, "").trim();
    if (!trimmed)
        return empty;
    let records = [];
    try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) {
            records = parsed.filter((r) => Boolean(r && typeof r === "object" && !Array.isArray(r)));
        }
        else if (parsed && typeof parsed === "object" && Array.isArray(parsed.rows)) {
            records = (parsed.rows).filter((r) => Boolean(r && typeof r === "object" && !Array.isArray(r)));
        }
    }
    catch {
        // Support JSONL / NDJSON
        const lines = trimmed.split(/\r?\n/).filter((l) => l.trim().startsWith("{"));
        for (const line of lines.slice(0, MAX_CSV_ROWS)) {
            try {
                const obj = JSON.parse(line);
                if (obj && typeof obj === "object" && !Array.isArray(obj))
                    records.push(obj);
            }
            catch { }
        }
    }
    if (!records.length)
        return empty;
    records = records.slice(0, MAX_CSV_ROWS);
    const headerSet = new Set();
    for (const rec of records.slice(0, 50)) {
        for (const k of Object.keys(rec)) {
            if (headerSet.size < MAX_CSV_COLS)
                headerSet.add(k);
        }
    }
    const headers = [...headerSet];
    const headerGridRow = headers.map((h) => h);
    const dataGridRows = records.map((rec) => headers.map((h) => {
        const v = rec[h];
        if (v === null || v === undefined)
            return "";
        if (typeof v === "object")
            return JSON.stringify(v);
        return String(v);
    }));
    const csvEquivalent = [
        headerGridRow.map((c) => csvCell(c)).join(","),
        ...dataGridRows.map((r) => r.map((c) => csvCell(c)).join(",")),
    ].join("\n");
    return validateCsvImport(columns, csvEquivalent, source, mapping, { headerRow: 1, ...opts });
}
export function validateStructuredImport(columns, text, source = "Imported file", mapping = {}, opts = {}) {
    const trimmed = text.replace(/^\uFEFF/, "").trimStart();
    if (/\.jsonl?$/i.test(source) || trimmed.startsWith("[") || (trimmed.startsWith("{") && !trimmed.includes(","))) {
        const jsonRes = validateJsonImport(columns, text, source, mapping, opts);
        if (jsonRes.mappedHeaders.length > 0 || jsonRes.validRows.length > 0 || jsonRes.rejectedRows.length > 0) {
            return jsonRes;
        }
    }
    return validateCsvImport(columns, text, source, mapping, opts);
}
export function validateCsvImport(columns, text, source = "Imported CSV", mapping = {}, opts = {}) {
    const inputColumns = columns.filter((c) => !c.formula);
    const empty = {
        headerRowIndex: 1,
        mappedHeaders: [],
        unmappedHeaders: [],
        headerSamples: {},
        missingRequiredColumns: inputColumns.filter((c) => c.required),
        duplicateCount: 0,
        validRows: [],
        rejectedRows: [],
    };
    const trimmed = (text.length > MAX_CSV_CHARS ? text.slice(0, MAX_CSV_CHARS) : text).replace(/^\uFEFF/, "").trim();
    if (!trimmed)
        return empty;
    const delimiter = detectDelimiter(trimmed);
    const grid = parseDelimited(trimmed, delimiter);
    if (grid.length < 2)
        return empty;
    let headerIdx = 0;
    if (typeof opts.headerRow === "number" && opts.headerRow >= 1 && opts.headerRow < grid.length) {
        headerIdx = opts.headerRow - 1;
    }
    else {
        let bestScore = scoreHeaderRow(grid[0], inputColumns);
        const maxScan = Math.min(5, grid.length - 1);
        for (let i = 1; i < maxScan; i++) {
            const s = scoreHeaderRow(grid[i], inputColumns);
            if (s > bestScore) {
                bestScore = s;
                headerIdx = i;
            }
        }
    }
    const headers = grid[headerIdx];
    const mappedHeaders = [];
    const unmappedHeaders = [];
    const headerSamples = {};
    const indexToCol = new Map();
    const usedCols = new Set();
    headers.forEach((header, idx) => {
        if (header) {
            const samples = [];
            for (let r = headerIdx + 1; r < grid.length && samples.length < 3; r++) {
                const v = (grid[r]?.[idx] ?? "").trim();
                if (v && !samples.includes(v))
                    samples.push(v);
            }
            headerSamples[header] = samples;
        }
        const norm = normalizeHeader(header);
        const chosen = Object.hasOwn(mapping, header) ? mapping[header] : undefined;
        const match = chosen === null
            ? undefined
            : chosen !== undefined
                ? inputColumns.find((c) => c.key === chosen && !usedCols.has(c.key))
                : inputColumns.find((c) => !usedCols.has(c.key) && (c.key === header.trim().toLowerCase() || normalizeHeader(c.label) === norm || normalizeHeader(c.key) === norm)) ??
                    inputColumns.find((c) => !usedCols.has(c.key) && norm.length >= 3 && (normalizeHeader(c.label).includes(norm) || norm.includes(normalizeHeader(c.label))));
        if (match) {
            usedCols.add(match.key);
            indexToCol.set(idx, match);
            mappedHeaders.push({ header, colKey: match.key, colLabel: match.label });
        }
        else if (header) {
            unmappedHeaders.push(header);
        }
    });
    const missingRequiredColumns = inputColumns.filter((c) => c.required && c.defaultValue === undefined && !usedCols.has(c.key));
    const seenFingerprints = new Set((opts.existingRows ?? []).map((r) => rowFingerprint(columns, r)).filter(Boolean));
    const seenRowsForUnique = (opts.existingRows ?? []).map((data) => ({ data }));
    const validRows = [];
    const rejectedRows = [];
    let duplicateCount = 0;
    for (let r = headerIdx + 1; r < grid.length; r++) {
        const cells = grid[r];
        const rawByKey = {};
        const citations = {};
        indexToCol.forEach((col, idx) => {
            const val = cells[idx] ?? "";
            rawByKey[col.key] = val;
            if (val !== "") {
                citations[col.key] = { source, quote: `Row ${r + 1}: ${val}` };
            }
        });
        const checked = validateRow(columns, rawByKey);
        if (checked.ok) {
            const fp = rowFingerprint(columns, checked.data);
            if (fp && seenFingerprints.has(fp)) {
                duplicateCount++;
                if (opts.skipDuplicates)
                    continue;
            }
            const uniqueFindings = checkUniqueViolations(columns, checked.data, seenRowsForUnique);
            if (Object.keys(uniqueFindings).length > 0) {
                rejectedRows.push({ rowNumber: r + 1, raw: rawByKey, findings: uniqueFindings });
                continue;
            }
            if (fp)
                seenFingerprints.add(fp);
            seenRowsForUnique.push({ data: checked.data });
            validRows.push({ rowNumber: r + 1, data: checked.data, citations });
        }
        else {
            rejectedRows.push({ rowNumber: r + 1, raw: rawByKey, findings: checked.findings });
        }
    }
    return {
        headerRowIndex: headerIdx + 1,
        mappedHeaders,
        unmappedHeaders,
        headerSamples,
        missingRequiredColumns,
        duplicateCount,
        validRows,
        rejectedRows,
    };
}
export const TABLE_TEMPLATES = [
    {
        id: "diligence",
        name: "Deal Diligence Matrix",
        category: "Finance & Deals",
        line: "Compare target companies with typed financials, multiples, and source-cited memos.",
        columns: [
            { key: "company", label: "Company", kind: "text", required: true },
            { key: "stage", label: "Stage", kind: "select", options: ["Series A", "Series B", "Growth", "Pass"] },
            { key: "arr", label: "ARR", kind: "currency", currency: "USD" },
            { key: "yoy_growth", label: "YoY Growth", kind: "percent" },
            { key: "gross_margin", label: "Gross Margin", kind: "percent" },
            { key: "memo_date", label: "Memo Date", kind: "date" },
            { key: "diligence_ready", label: "IC Ready", kind: "boolean" },
        ],
        sampleRows: [
            {
                data: {
                    company: "Meridian Ledger",
                    stage: "Series B",
                    arr: 14800000,
                    yoy_growth: 138,
                    gross_margin: 81.5,
                    memo_date: "2026-11-18",
                    diligence_ready: true,
                },
                citations: {
                    arr: { source: "Meridian Q3 Board Deck.pdf", page: 7, quote: "Ending Q3 contracted ARR reached $14.8M across 94 enterprise accounts." },
                    gross_margin: { source: "Meridian Q3 Financials.pdf", page: 3, quote: "GAAP gross margin expanded to 81.5% following infrastructure migration." },
                },
            },
            {
                data: {
                    company: "Northstar Freight",
                    stage: "Growth",
                    arr: 31200000,
                    yoy_growth: 74,
                    gross_margin: 68.2,
                    memo_date: "2026-12-01",
                    diligence_ready: true,
                },
                citations: {
                    arr: { source: "Northstar Data Room Summary.pdf", page: 2, quote: "Annual recurring revenue stands at $31.2M as of November 30." },
                },
            },
            {
                data: {
                    company: "Kestrel Compute",
                    stage: "Series A",
                    arr: 4200000,
                    yoy_growth: 215,
                    gross_margin: 76,
                    memo_date: "2026-12-08",
                    diligence_ready: false,
                },
                citations: {
                    yoy_growth: { source: "Kestrel Investor Update.pdf", page: 1, quote: "Net ARR grew 215% year-over-year with zero enterprise churn." },
                },
            },
        ],
        sampleProposal: {
            agent: "Claude Code",
            source: "Vesper Q4 Memo.pdf",
            data: {
                company: "Vesper Treasury",
                stage: "Series B",
                arr: 18400000,
                yoy_growth: 112,
                gross_margin: 84,
                memo_date: "2026-12-10",
                diligence_ready: true,
            },
            citations: {
                arr: { source: "Vesper Q4 Memo.pdf", page: 4, quote: "Verified contracted ARR is $18.4M with 134% net dollar retention." },
                gross_margin: { source: "Vesper Q4 Memo.pdf", page: 9, quote: "Software gross margin held steady at 84.0% in Q4." },
            },
        },
    },
    {
        id: "contracts",
        name: "Vendor & Contract Audit",
        category: "Procurement & Legal",
        line: "Extract renewal dates, annual spend, and auto-renew clauses from PDFs with page citations.",
        columns: [
            { key: "vendor", label: "Vendor", kind: "text", required: true },
            { key: "category", label: "Category", kind: "select", options: ["Infrastructure", "Security", "Data", "Legal", "Other"] },
            { key: "annual_spend", label: "Annual Spend", kind: "currency", currency: "USD" },
            { key: "renewal_date", label: "Renewal Date", kind: "date" },
            { key: "auto_renew", label: "Auto-Renew", kind: "boolean" },
            { key: "notice_days", label: "Notice Days", kind: "number" },
        ],
        sampleRows: [
            {
                data: { vendor: "Cloudflare Enterprise", category: "Infrastructure", annual_spend: 96000, renewal_date: "2027-03-31", auto_renew: true, notice_days: 60 },
                citations: {
                    notice_days: { source: "Cloudflare MSA 2026.pdf", page: 11, quote: "Either party may opt out of renewal with 60 days written notice." },
                },
            },
            {
                data: { vendor: "Snowflake Capacity", category: "Data", annual_spend: 240000, renewal_date: "2027-06-15", auto_renew: false, notice_days: 30 },
                citations: {
                    annual_spend: { source: "Snowflake Order Form.pdf", page: 1, quote: "Annual capacity commitment: $240,000 USD billed upfront." },
                },
            },
        ],
    },
    {
        id: "fpa",
        name: "Quarterly FP&A Schedule",
        category: "Corporate Finance",
        line: "Typed revenue, budget, and live computed variance columns with strict validation and code exports.",
        columns: [
            { key: "line_item", label: "Line Item", kind: "text", required: true },
            { key: "department", label: "Department", kind: "select", options: ["Revenue", "COGS", "R&D", "S&M", "G&A"] },
            { key: "actual", label: "Actual", kind: "currency", currency: "USD" },
            { key: "budget", label: "Budget", kind: "currency", currency: "USD" },
            { key: "variance", label: "Variance", kind: "percent", formula: "ROUND(({actual} - {budget}) / {budget} * 100, 1)" },
            { key: "approved", label: "Approved", kind: "boolean" },
        ],
        sampleRows: [
            {
                data: { line_item: "Enterprise Subscriptions", department: "Revenue", actual: 4820000, budget: 4500000, variance: 7.1, approved: true },
            },
            {
                data: { line_item: "Cloud Compute & Inference", department: "COGS", actual: 610000, budget: 640000, variance: -4.7, approved: true },
            },
        ],
    },
    {
        id: "evals",
        name: "Agent Eval & QA Matrix",
        category: "Engineering",
        line: "Typed benchmark datasets with expected values, pass rates, latency, and human verdict calls.",
        columns: [
            { key: "case_id", label: "Case", kind: "text", required: true },
            { key: "suite", label: "Suite", kind: "select", options: ["Extraction", "Reasoning", "Safety", "SQL"] },
            { key: "score", label: "Score", kind: "percent", min: 0, max: 100 },
            { key: "latency_ms", label: "Latency (ms)", kind: "number", min: 0 },
            { key: "passed", label: "Passed", kind: "boolean" },
            { key: "notes", label: "Notes", kind: "text" },
        ],
        sampleRows: [
            {
                data: { case_id: "10-K revenue table extraction", suite: "Extraction", score: 98.5, latency_ms: 1420, passed: true, notes: "Exact citation on page 42" },
            },
            {
                data: { case_id: "Multi-currency invoice normalization", suite: "Extraction", score: 94, latency_ms: 1180, passed: true, notes: "Converted EUR to USD cleanly" },
            },
        ],
    },
    {
        id: "onboarding",
        name: "Customer Onboarding Roster",
        category: "Customer Success",
        line: "Clean customer, contact email, phone, plan tier, and go-live dates before data enters your CRM or billing.",
        columns: [
            { key: "account", label: "Account", kind: "text", required: true },
            { key: "contact_email", label: "Contact Email", kind: "email", required: true, unique: true },
            { key: "phone", label: "Phone", kind: "phone" },
            { key: "tier", label: "Plan", kind: "select", options: ["Starter", "Team", "Organization"] },
            { key: "arr", label: "ARR", kind: "currency", currency: "USD", min: 0 },
            { key: "go_live", label: "Go-Live Date", kind: "date" },
        ],
        sampleRows: [
            {
                data: {
                    account: "Harbor Logistics",
                    contact_email: "ops@harborlogistics.com",
                    phone: "+1 (415) 555-0192",
                    tier: "Organization",
                    arr: 48000,
                    go_live: "2026-12-15",
                },
            },
            {
                data: {
                    account: "Redwood Health",
                    contact_email: "impl@redwoodhealth.org",
                    phone: "+1 (212) 555-0148",
                    tier: "Team",
                    arr: 3000,
                    go_live: "2026-12-20",
                },
            },
        ],
    },
    {
        id: "soc2-vendors",
        name: "SOC 2 Vendor Risk Register",
        category: "Security & Compliance",
        line: "Track critical sub-processors, PII access tiers, SOC 2 Type II attestations, and annual security review dates.",
        columns: [
            { key: "vendor", label: "Vendor", kind: "text", required: true, unique: true },
            { key: "risk_tier", label: "Risk Tier", kind: "select", options: ["Critical", "High", "Medium", "Low"], required: true },
            { key: "data_access", label: "Data Access", kind: "select", options: ["Customer PII", "Internal Only", "None"] },
            { key: "soc2_type2", label: "SOC 2 Type II", kind: "boolean" },
            { key: "reviewed_on", label: "Last Reviewed", kind: "date" },
            { key: "security_contact", label: "Security Contact", kind: "email" },
        ],
        sampleRows: [
            {
                data: {
                    vendor: "Neon Database",
                    risk_tier: "Critical",
                    data_access: "Customer PII",
                    soc2_type2: true,
                    reviewed_on: "2026-11-04",
                    security_contact: "security@neon.tech",
                },
                citations: {
                    soc2_type2: { source: "Neon SOC2 Bridge Letter 2026.pdf", page: 2, quote: "Type II examination period covered November 1 through October 31 with zero exceptions." },
                },
            },
            {
                data: {
                    vendor: "Resend",
                    risk_tier: "High",
                    data_access: "Customer PII",
                    soc2_type2: true,
                    reviewed_on: "2026-10-19",
                    security_contact: "trust@resend.com",
                },
            },
        ],
    },
    {
        id: "arr-waterfall",
        name: "SaaS ARR Waterfall",
        category: "Finance & Deals",
        line: "Track starting ARR, expansion, contraction, and live computed ending ARR and net dollar retention per cohort.",
        columns: [
            { key: "period", label: "Quarter", kind: "text", required: true, unique: true },
            { key: "starting_arr", label: "Starting ARR", kind: "currency", currency: "USD", min: 0, required: true },
            { key: "expansion_arr", label: "Expansion", kind: "currency", currency: "USD", min: 0 },
            { key: "churn_arr", label: "Churn", kind: "currency", currency: "USD", min: 0 },
            { key: "ending_arr", label: "Ending ARR", kind: "currency", currency: "USD", formula: "{starting_arr} + {expansion_arr} - {churn_arr}" },
            { key: "ndr", label: "Net Retention", kind: "percent", formula: "ROUND(({starting_arr} + {expansion_arr} - {churn_arr}) / {starting_arr} * 100, 1)" },
        ],
        sampleRows: [
            {
                data: { period: "2026-Q3", starting_arr: 8400000, expansion_arr: 1260000, churn_arr: 290000, ending_arr: 9370000, ndr: 111.5 },
            },
            {
                data: { period: "2026-Q4", starting_arr: 9370000, expansion_arr: 1640000, churn_arr: 210000, ending_arr: 10800000, ndr: 115.3 },
            },
        ],
    },
    {
        id: "invoices",
        name: "Accounts Payable Invoice Audit",
        category: "Corporate Finance",
        line: "Extract cited invoice totals, tax lines, and due dates from vendor PDFs before approving payouts.",
        columns: [
            { key: "invoice_no", label: "Invoice #", kind: "text", required: true, unique: true },
            { key: "supplier", label: "Supplier", kind: "text", required: true },
            { key: "subtotal", label: "Subtotal", kind: "currency", currency: "USD", min: 0 },
            { key: "tax", label: "Tax", kind: "currency", currency: "USD", min: 0 },
            { key: "total", label: "Total", kind: "currency", currency: "USD", formula: "ROUND({subtotal} + {tax}, 2)" },
            { key: "due_date", label: "Due Date", kind: "date" },
            { key: "status", label: "Status", kind: "select", options: ["Queued", "Approved", "Paid", "Disputed"] },
        ],
        sampleRows: [
            {
                data: { invoice_no: "INV-2026-0841", supplier: "Vercel Inc.", subtotal: 4200, tax: 0, total: 4200, due_date: "2026-12-31", status: "Approved" },
                citations: {
                    subtotal: { source: "Vercel-Dec-2026.pdf", page: 1, quote: "Enterprise Pro bandwidth & compute commitment: $4,200.00." },
                },
            },
            {
                data: { invoice_no: "INV-2026-0894", supplier: "Linear Orbit", subtotal: 1440, tax: 115.2, total: 1555.2, due_date: "2027-01-15", status: "Queued" },
            },
        ],
    },
    {
        id: "cap-table",
        name: "Cap Table & Option Ledger",
        category: "Finance & Deals",
        line: "Keep stakeholder share counts, security classes, grant dates, and computed position values cited to closing docs.",
        columns: [
            { key: "stakeholder", label: "Stakeholder", kind: "text", required: true },
            { key: "security_class", label: "Class", kind: "select", options: ["Common", "Seed Preferred", "Series A", "ISO Grant"] },
            { key: "shares", label: "Shares", kind: "number", min: 0, required: true },
            { key: "share_price", label: "Price / Share", kind: "currency", currency: "USD", min: 0 },
            { key: "position_value", label: "Implied Value", kind: "currency", currency: "USD", formula: "ROUND({shares} * {share_price}, 2)" },
            { key: "grant_date", label: "Grant Date", kind: "date" },
        ],
        sampleRows: [
            {
                data: { stakeholder: "Founders Trust", security_class: "Common", shares: 4500000, share_price: 4.2, position_value: 18900000, grant_date: "2025-02-14" },
            },
            {
                data: { stakeholder: "Horizon Ventures LP", security_class: "Series A", shares: 1850000, share_price: 4.2, position_value: 7770000, grant_date: "2026-05-20" },
                citations: {
                    shares: { source: "Series-A-SPA-Executed.pdf", page: 18, quote: "1,850,000 Series A Preferred Shares issued at $4.2000 per share." },
                },
            },
        ],
    },
    {
        id: "lead-routing",
        name: "RevOps Lead & Territory Sheet",
        category: "Revenue Operations",
        line: "Validate inbound domains, unique work emails, headcount brackets, and territory assignments before CRM sync.",
        columns: [
            { key: "company", label: "Company", kind: "text", required: true },
            { key: "website", label: "Website", kind: "url" },
            { key: "work_email", label: "Work Email", kind: "email", required: true, unique: true },
            { key: "employees", label: "Employees", kind: "number", min: 1 },
            { key: "segment", label: "Segment", kind: "select", options: ["Enterprise", "Mid-Market", "Growth"] },
            { key: "qualified", label: "Qualified", kind: "boolean" },
        ],
        sampleRows: [
            {
                data: { company: "Lattice Grid", website: "https://latticegrid.io", work_email: "vp-eng@latticegrid.io", employees: 640, segment: "Enterprise", qualified: true },
            },
            {
                data: { company: "Sable Robotics", website: "https://sablerobotics.com", work_email: "ops@sablerobotics.com", employees: 115, segment: "Mid-Market", qualified: true },
            },
        ],
    },
    {
        id: "pricing-matrix",
        name: "Product Packaging & Tier Matrix",
        category: "Product & GTM",
        line: "Maintain one typed source of truth for plan entitlements, quotas, and pricing exports across docs and code.",
        columns: [
            { key: "capability", label: "Capability", kind: "text", required: true, unique: true },
            { key: "group_name", label: "Area", kind: "select", options: ["Core Grid", "Agents & MCP", "Security", "Support"] },
            { key: "free_tier", label: "Free", kind: "boolean" },
            { key: "pro_tier", label: "Pro", kind: "boolean" },
            { key: "team_tier", label: "Team", kind: "boolean" },
            { key: "limit_note", label: "Quota Note", kind: "text" },
        ],
        sampleRows: [
            {
                data: { capability: "Live 11-tool MCP server", group_name: "Agents & MCP", free_tier: true, pro_tier: true, team_tier: true, limit_note: "OAuth 2.1 included" },
            },
            {
                data: { capability: "HMAC-signed approval webhooks", group_name: "Agents & MCP", free_tier: false, pro_tier: false, team_tier: true, limit_note: "3x automatic retry" },
            },
        ],
    },
    {
        id: "clinical-qa",
        name: "Regulatory & Protocol Audit Log",
        category: "Security & Compliance",
        line: "Record trial or compliance site inspections with cited findings, enrollment counts, and verification dates.",
        columns: [
            { key: "protocol_id", label: "Protocol ID", kind: "text", required: true, unique: true },
            { key: "site_name", label: "Site", kind: "text", required: true },
            { key: "phase", label: "Stage", kind: "select", options: ["Phase I", "Phase II", "Phase III", "Post-Market"] },
            { key: "participants", label: "Enrolled", kind: "number", min: 0 },
            { key: "audit_date", label: "Audit Date", kind: "date" },
            { key: "passed_audit", label: "Compliant", kind: "boolean" },
        ],
        sampleRows: [
            {
                data: { protocol_id: "PRT-204-A", site_name: "Boston General Site 02", phase: "Phase II", participants: 148, audit_date: "2026-11-28", passed_audit: true },
                citations: {
                    passed_audit: { source: "Site-02-Monitoring-Report.pdf", page: 6, quote: "All 148 informed consent forms verified with zero protocol deviations." },
                },
            },
            {
                data: { protocol_id: "PRT-204-B", site_name: "Chicago Lakeshore Clinic", phase: "Phase II", participants: 92, audit_date: "2026-12-05", passed_audit: true },
            },
        ],
    },
];
export function inferColumnsFromText(text) {
    const trimmed = (text.length > MAX_CSV_CHARS ? text.slice(0, MAX_CSV_CHARS) : text).replace(/^\uFEFF/, "").trim();
    if (!trimmed)
        return [];
    let headers = [];
    let sampleRows = [];
    if (trimmed.startsWith("[") || (trimmed.startsWith("{") && !trimmed.includes(","))) {
        let records = [];
        try {
            const parsed = JSON.parse(trimmed);
            if (Array.isArray(parsed)) {
                records = parsed.filter((r) => Boolean(r && typeof r === "object" && !Array.isArray(r)));
            }
            else if (parsed && typeof parsed === "object" && Array.isArray(parsed.rows)) {
                records = (parsed.rows).filter((r) => Boolean(r && typeof r === "object" && !Array.isArray(r)));
            }
        }
        catch {
            for (const line of trimmed.split(/\r?\n/).filter((l) => l.trim().startsWith("{")).slice(0, 250)) {
                try {
                    const obj = JSON.parse(line);
                    if (obj && typeof obj === "object" && !Array.isArray(obj))
                        records.push(obj);
                }
                catch { }
            }
        }
        if (records.length > 0) {
            const set = new Set();
            for (const r of records.slice(0, 50)) {
                for (const k of Object.keys(r)) {
                    if (set.size < TABLE_LIMITS.columns)
                        set.add(k);
                }
            }
            headers = [...set];
            sampleRows = records.slice(0, 250).map((rec) => headers.map((h) => {
                const v = rec[h];
                if (v === null || v === undefined)
                    return "";
                if (typeof v === "object")
                    return JSON.stringify(v);
                return String(v).trim();
            }));
        }
    }
    if (headers.length === 0) {
        const delimiter = detectDelimiter(trimmed);
        const grid = parseDelimited(trimmed, delimiter);
        if (grid.length === 0)
            return [];
        headers = grid[0].slice(0, TABLE_LIMITS.columns);
        sampleRows = grid.slice(1, 251);
    }
    const out = [];
    headers.forEach((rawHeader, colIdx) => {
        const label = (rawHeader.trim() || `Column ${colIdx + 1}`).slice(0, 48);
        const key = columnKeyFor(label, out);
        const values = sampleRows.map((r) => (r[colIdx] ?? "").trim());
        const nonEmpty = values.filter((v) => v !== "");
        if (nonEmpty.length === 0) {
            out.push({ key, label, kind: "text" });
            return;
        }
        const ratio = (fn) => nonEmpty.filter(fn).length / nonEmpty.length;
        const lowerHeader = label.toLowerCase();
        let kind = "text";
        let options;
        let currency;
        if (ratio((v) => /^(true|false|yes|no)$/i.test(v)) >= 0.8 ||
            (/\b(is_|has_|active|ready|approved|passed|enabled|verified|compliant|qualified|renew)\b/i.test(lowerHeader) &&
                ratio((v) => validateCell({ key, label, kind: "boolean" }, v).ok) >= 0.8)) {
            kind = "boolean";
        }
        else if (ratio((v) => validateCell({ key, label, kind: "email" }, v).ok) >= 0.75) {
            kind = "email";
        }
        else if (ratio((v) => /^https?:\/\//i.test(v) && validateCell({ key, label, kind: "url" }, v).ok) >= 0.75) {
            kind = "url";
        }
        else if ((ratio((v) => /[$€£]/.test(v)) >= 0.5 ||
            /\b(arr|mrr|price|cost|spend|amount|revenue|budget|salary|fee|total|subtotal|tax|valuation)\b/i.test(lowerHeader)) &&
            ratio((v) => validateCell({ key, label, kind: "currency" }, v).ok) >= 0.65) {
            kind = "currency";
            currency = "USD";
        }
        else if ((ratio((v) => v.includes("%")) >= 0.5 ||
            /\b(pct|percent|rate|margin|growth|yoy|ndr|score|variance)\b/i.test(lowerHeader)) &&
            ratio((v) => validateCell({ key, label, kind: "percent" }, v).ok) >= 0.65) {
            kind = "percent";
        }
        else if (ratio((v) => !v.includes("%") &&
            !/[$€£]/.test(v) &&
            (/[/-]/.test(v) || /[a-z]{3}/i.test(v)) &&
            validateCell({ key, label, kind: "date" }, v).ok) >= 0.75) {
            kind = "date";
        }
        else if (/\b(phone|tel|mobile|cell)\b/i.test(lowerHeader) &&
            ratio((v) => validateCell({ key, label, kind: "phone" }, v).ok) >= 0.75) {
            kind = "phone";
        }
        else if (ratio((v) => validateCell({ key, label, kind: "number" }, v).ok) >= 0.75) {
            kind = "number";
        }
        else if (nonEmpty.length >= 3) {
            const distinct = [];
            for (const v of nonEmpty) {
                if (v.length <= 32 && !distinct.includes(v))
                    distinct.push(v);
            }
            if (distinct.length >= 2 && distinct.length <= Math.min(7, Math.ceil(nonEmpty.length * 0.65))) {
                kind = "select";
                options = distinct;
            }
        }
        const validNonEmpty = nonEmpty.filter((v) => validateCell({ key, label, kind, options, currency }, v).ok);
        const required = sampleRows.length >= 2 && nonEmpty.length === sampleRows.length && validNonEmpty.length >= Math.ceil(sampleRows.length * 0.65);
        const distinctValid = new Set(validNonEmpty.map((v) => v.toLowerCase()));
        const unique = validNonEmpty.length >= 2 &&
            distinctValid.size === validNonEmpty.length &&
            (kind === "email" || /\b(id|sku|slug|code|invoice)\b/i.test(lowerHeader));
        out.push({
            key,
            label,
            kind,
            ...(currency ? { currency } : {}),
            ...(options ? { options } : {}),
            ...(required ? { required: true } : {}),
            ...(unique ? { unique: true } : {}),
        });
    });
    return cleanColumns(out);
}
export function templateById(id) {
    return TABLE_TEMPLATES.find((t) => t.id === id) ?? null;
}
