// Generated from Typesheet core table engine (zero dependencies)
const MAX_FORMULA_LEN = 240;
const MAX_AST_DEPTH = 16;
const MAX_CALL_ARGS = 16;
const ALLOWED_FUNCTIONS = new Set([
    "ROUND",
    "ABS",
    "FLOOR",
    "CEIL",
    "MIN",
    "MAX",
    "IF",
    "COALESCE",
    "ISBLANK",
    "AND",
    "OR",
    "NOT",
    "PCT_CHANGE",
    "CONCAT",
    "UPPER",
    "LOWER",
    "TRIM",
    "LEN",
    "DAYS_BETWEEN",
]);
function tokenize(input) {
    const s = input.trim().replace(/^=/, "").trim();
    if (!s)
        throw new Error("Formula cannot be empty.");
    if (s.length > MAX_FORMULA_LEN)
        throw new Error(`Formula exceeds ${MAX_FORMULA_LEN} characters.`);
    const tokens = [];
    let i = 0;
    while (i < s.length) {
        const ch = s[i];
        if (/\s/.test(ch)) {
            i++;
            continue;
        }
        if (ch === "{") {
            const close = s.indexOf("}", i + 1);
            if (close < 0)
                throw new Error("Unclosed column reference '{'.");
            const key = s.slice(i + 1, close).trim();
            if (!/^[a-z][a-z0-9_]{0,39}$/.test(key)) {
                throw new Error(`Invalid column reference "{${key}}". Use snake_case column keys.`);
            }
            tokens.push({ kind: "ref", key });
            i = close + 1;
            continue;
        }
        if (ch === "'" || ch === '"') {
            const quote = ch;
            i++;
            let val = "";
            let closed = false;
            while (i < s.length) {
                const c = s[i];
                if (c === "\\" && i + 1 < s.length) {
                    val += s[i + 1];
                    i += 2;
                    continue;
                }
                if (c === quote) {
                    closed = true;
                    i++;
                    break;
                }
                val += c;
                i++;
            }
            if (!closed)
                throw new Error("Unclosed string literal in formula.");
            tokens.push({ kind: "str", value: val });
            continue;
        }
        if (/\d/.test(ch) || (ch === "." && /\d/.test(s[i + 1] ?? ""))) {
            const start = i;
            let sawDot = false;
            while (i < s.length) {
                const c = s[i];
                if (c === ".") {
                    if (sawDot)
                        break;
                    sawDot = true;
                    i++;
                }
                else if (/\d/.test(c)) {
                    i++;
                }
                else {
                    break;
                }
            }
            const n = Number(s.slice(start, i));
            if (!Number.isFinite(n))
                throw new Error("Invalid number in formula.");
            tokens.push({ kind: "num", value: n });
            continue;
        }
        if (/[A-Za-z_]/.test(ch)) {
            const start = i;
            while (i < s.length && /[A-Za-z0-9_]/.test(s[i]))
                i++;
            const raw = s.slice(start, i);
            const lower = raw.toLowerCase();
            if (lower === "true")
                tokens.push({ kind: "bool", value: true });
            else if (lower === "false")
                tokens.push({ kind: "bool", value: false });
            else if (lower === "null")
                tokens.push({ kind: "null" });
            else
                tokens.push({ kind: "ident", name: raw.toUpperCase() });
            continue;
        }
        if (ch === "(") {
            tokens.push({ kind: "lparen" });
            i++;
            continue;
        }
        if (ch === ")") {
            tokens.push({ kind: "rparen" });
            i++;
            continue;
        }
        if (ch === ",") {
            tokens.push({ kind: "comma" });
            i++;
            continue;
        }
        const two = s.slice(i, i + 2);
        if (two === "==" || two === "!=" || two === "<>" || two === "<=" || two === ">=") {
            tokens.push({ kind: "op", op: two === "==" ? "=" : two === "<>" ? "!=" : two });
            i += 2;
            continue;
        }
        if ("+-*/%=<>".includes(ch)) {
            tokens.push({ kind: "op", op: ch });
            i++;
            continue;
        }
        throw new Error(`Unexpected character "${ch}" in formula.`);
    }
    return tokens;
}
export function parseFormula(input) {
    const tokens = tokenize(input);
    let pos = 0;
    const peek = () => tokens[pos];
    const next = () => tokens[pos++];
    function parseComparison(depth) {
        if (depth > MAX_AST_DEPTH)
            throw new Error("Formula is nested too deeply.");
        let left = parseAdditive(depth);
        while (true) {
            const t = peek();
            if (t?.kind === "op" && ["=", "!=", "<", "<=", ">", ">="].includes(t.op)) {
                next();
                const right = parseAdditive(depth);
                left = { kind: "binary", op: t.op, left, right };
            }
            else {
                break;
            }
        }
        return left;
    }
    function parseAdditive(depth) {
        if (depth > MAX_AST_DEPTH)
            throw new Error("Formula is nested too deeply.");
        let left = parseMultiplicative(depth);
        while (true) {
            const t = peek();
            if (t?.kind === "op" && (t.op === "+" || t.op === "-")) {
                next();
                const right = parseMultiplicative(depth);
                left = { kind: "binary", op: t.op, left, right };
            }
            else {
                break;
            }
        }
        return left;
    }
    function parseMultiplicative(depth) {
        if (depth > MAX_AST_DEPTH)
            throw new Error("Formula is nested too deeply.");
        let left = parseUnary(depth);
        while (true) {
            const t = peek();
            if (t?.kind === "op" && (t.op === "*" || t.op === "/" || t.op === "%")) {
                next();
                const right = parseUnary(depth);
                left = { kind: "binary", op: t.op, left, right };
            }
            else {
                break;
            }
        }
        return left;
    }
    function parseUnary(depth) {
        if (depth > MAX_AST_DEPTH)
            throw new Error("Formula is nested too deeply.");
        const t = peek();
        if (t?.kind === "op" && (t.op === "-" || t.op === "+")) {
            next();
            return { kind: "unary", op: t.op, arg: parseUnary(depth + 1) };
        }
        return parsePrimary(depth);
    }
    function parsePrimary(depth) {
        if (depth > MAX_AST_DEPTH)
            throw new Error("Formula is nested too deeply.");
        const t = next();
        if (!t)
            throw new Error("Unexpected end of formula.");
        if (t.kind === "num" || t.kind === "str" || t.kind === "bool")
            return { kind: "lit", value: t.value };
        if (t.kind === "null")
            return { kind: "lit", value: null };
        if (t.kind === "ref")
            return { kind: "ref", key: t.key };
        if (t.kind === "lparen") {
            const inner = parseComparison(depth + 1);
            if (next()?.kind !== "rparen")
                throw new Error("Expected closing ')'.");
            return inner;
        }
        if (t.kind === "ident") {
            if (!ALLOWED_FUNCTIONS.has(t.name)) {
                throw new Error(`Unknown formula function "${t.name}".`);
            }
            if (next()?.kind !== "lparen")
                throw new Error(`Expected '(' after ${t.name}.`);
            const args = [];
            if (peek()?.kind !== "rparen") {
                while (true) {
                    if (args.length >= MAX_CALL_ARGS)
                        throw new Error(`Too many arguments in ${t.name}().`);
                    args.push(parseComparison(depth + 1));
                    if (peek()?.kind === "comma") {
                        next();
                        continue;
                    }
                    break;
                }
            }
            if (next()?.kind !== "rparen")
                throw new Error(`Expected ')' closing ${t.name}().`);
            return { kind: "call", fn: t.name, args };
        }
        throw new Error("Invalid formula expression.");
    }
    const ast = parseComparison(0);
    if (pos < tokens.length)
        throw new Error("Unexpected trailing tokens in formula.");
    return ast;
}
export function formulaDependencies(ast) {
    const deps = new Set();
    function walk(node) {
        if (node.kind === "ref")
            deps.add(node.key);
        else if (node.kind === "unary")
            walk(node.arg);
        else if (node.kind === "binary") {
            walk(node.left);
            walk(node.right);
        }
        else if (node.kind === "call") {
            for (const a of node.args)
                walk(a);
        }
    }
    walk(ast);
    return [...deps];
}
export function validateFormula(expr, allowedColumnKeys, selfKey) {
    const normalized = expr.trim().replace(/^=/, "").trim();
    try {
        const ast = parseFormula(normalized);
        const deps = formulaDependencies(ast);
        if (selfKey && deps.includes(selfKey)) {
            return { ok: false, error: `Formula on "${selfKey}" cannot reference itself.` };
        }
        if (allowedColumnKeys) {
            const missing = deps.find((d) => !allowedColumnKeys.has(d));
            if (missing) {
                return { ok: false, error: `Formula references unknown column "{${missing}}".` };
            }
        }
        return { ok: true, normalized, ast, deps };
    }
    catch (e) {
        return { ok: false, error: e instanceof Error ? e.message : "Invalid formula." };
    }
}
function asFiniteNumber(v) {
    if (v === null || v === "")
        return null;
    if (typeof v === "number")
        return Number.isFinite(v) ? v : null;
    if (typeof v === "boolean")
        return v ? 1 : 0;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
}
function asTruthy(v) {
    return v !== null && v !== false && v !== 0 && v !== "";
}
export function evalFormulaAst(ast, row) {
    switch (ast.kind) {
        case "lit":
            return ast.value;
        case "ref": {
            const v = row[ast.key];
            return v === undefined ? null : v;
        }
        case "unary": {
            const v = asFiniteNumber(evalFormulaAst(ast.arg, row));
            if (v === null)
                return null;
            return ast.op === "-" ? -v : v;
        }
        case "binary": {
            const l = evalFormulaAst(ast.left, row);
            const r = evalFormulaAst(ast.right, row);
            if (ast.op === "=" || ast.op === "!=") {
                const eq = l === r;
                return ast.op === "=" ? eq : !eq;
            }
            if (ast.op === "<" || ast.op === "<=" || ast.op === ">" || ast.op === ">=") {
                if (l === null || r === null)
                    return false;
                const ln = asFiniteNumber(l);
                const rn = asFiniteNumber(r);
                if (ln !== null && rn !== null) {
                    if (ast.op === "<")
                        return ln < rn;
                    if (ast.op === "<=")
                        return ln <= rn;
                    if (ast.op === ">")
                        return ln > rn;
                    return ln >= rn;
                }
                const ls = String(l);
                const rs = String(r);
                if (ast.op === "<")
                    return ls < rs;
                if (ast.op === "<=")
                    return ls <= rs;
                if (ast.op === ">")
                    return ls > rs;
                return ls >= rs;
            }
            const ln = asFiniteNumber(l);
            const rn = asFiniteNumber(r);
            if (ln === null || rn === null)
                return null;
            if (ast.op === "+")
                return ln + rn;
            if (ast.op === "-")
                return ln - rn;
            if (ast.op === "*")
                return ln * rn;
            if (ast.op === "/")
                return rn === 0 ? null : ln / rn;
            return rn === 0 ? null : ln % rn;
        }
        case "call": {
            const fn = ast.fn;
            if (fn === "IF") {
                const cond = ast.args[0] ? evalFormulaAst(ast.args[0], row) : null;
                if (asTruthy(cond))
                    return ast.args[1] ? evalFormulaAst(ast.args[1], row) : null;
                return ast.args[2] ? evalFormulaAst(ast.args[2], row) : null;
            }
            if (fn === "COALESCE") {
                for (const arg of ast.args) {
                    const val = evalFormulaAst(arg, row);
                    if (val !== null && val !== "")
                        return val;
                }
                return null;
            }
            if (fn === "AND") {
                return ast.args.every((a) => asTruthy(evalFormulaAst(a, row)));
            }
            if (fn === "OR") {
                return ast.args.some((a) => asTruthy(evalFormulaAst(a, row)));
            }
            const vals = ast.args.map((a) => evalFormulaAst(a, row));
            if (fn === "NOT")
                return !asTruthy(vals[0] ?? null);
            if (fn === "ISBLANK")
                return vals[0] === null || vals[0] === undefined || vals[0] === "";
            if (fn === "ROUND") {
                const x = asFiniteNumber(vals[0] ?? null);
                if (x === null)
                    return null;
                const digits = Math.max(-6, Math.min(8, Math.trunc(asFiniteNumber(vals[1] ?? 0) ?? 0)));
                const factor = 10 ** digits;
                return Math.round(x * factor) / factor;
            }
            if (fn === "ABS") {
                const x = asFiniteNumber(vals[0] ?? null);
                return x === null ? null : Math.abs(x);
            }
            if (fn === "FLOOR") {
                const x = asFiniteNumber(vals[0] ?? null);
                return x === null ? null : Math.floor(x);
            }
            if (fn === "CEIL") {
                const x = asFiniteNumber(vals[0] ?? null);
                return x === null ? null : Math.ceil(x);
            }
            if (fn === "MIN" || fn === "MAX") {
                const nums = vals.map(asFiniteNumber).filter((n) => n !== null);
                if (!nums.length)
                    return null;
                return fn === "MIN" ? Math.min(...nums) : Math.max(...nums);
            }
            if (fn === "PCT_CHANGE") {
                const actual = asFiniteNumber(vals[0] ?? null);
                const base = asFiniteNumber(vals[1] ?? null);
                if (actual === null || base === null || base === 0)
                    return null;
                return Math.round(((actual - base) / Math.abs(base)) * 10000) / 100;
            }
            if (fn === "CONCAT") {
                return vals.map((v) => (v === null || v === undefined ? "" : String(v))).join("");
            }
            if (fn === "UPPER")
                return vals[0] === null || vals[0] === undefined ? null : String(vals[0]).toUpperCase();
            if (fn === "LOWER")
                return vals[0] === null || vals[0] === undefined ? null : String(vals[0]).toLowerCase();
            if (fn === "TRIM")
                return vals[0] === null || vals[0] === undefined ? null : String(vals[0]).trim();
            if (fn === "LEN")
                return vals[0] === null || vals[0] === undefined ? 0 : String(vals[0]).length;
            if (fn === "DAYS_BETWEEN") {
                if (!vals[0] || !vals[1])
                    return null;
                const t1 = Date.parse(String(vals[0]));
                const t2 = Date.parse(String(vals[1]));
                if (!Number.isFinite(t1) || !Number.isFinite(t2))
                    return null;
                return Math.round((t2 - t1) / 86_400_000);
            }
            return null;
        }
    }
}
