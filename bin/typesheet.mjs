#!/usr/bin/env node
import fs from "node:fs"
import path from "node:path"
import {
  COLUMN_KIND_LABEL,
  inferColumnsFromText,
  toCsv,
  toJsonSchema,
  toPydantic,
  toSql,
  toTypeScript,
  toZod,
  validateStructuredImport,
} from "../lib/schema.mjs"
import { listXlsxSheets, xlsxToCsv } from "../lib/xlsx.mjs"

const MCP_URL = "https://typesheet.com/mcp/tables"
const CURSOR_DEEPLINK =
  "cursor://anysphere.cursor-deeplink/mcp/install?name=typesheet&config=eyJ1cmwiOiJodHRwczovL3R5cGVzaGVldC5jb20vbWNwL3RhYmxlcyJ9"
const VSCODE_DEEPLINK =
  "vscode:mcp/install?%7B%22name%22%3A%22typesheet%22%2C%22type%22%3A%22http%22%2C%22url%22%3A%22https%3A%2F%2Ftypesheet.com%2Fmcp%2Ftables%22%7D"

function usage() {
  process.stdout.write(`typesheet v2.1.0 — Strictly typed spreadsheets, schema codegen & MCP setup

Usage:
  npx github:typesheet/plugins codegen <file.csv|tsv|xlsx|json> [--format zod|ts|sql|py|json] [--name <Name>] [--sheet <0>]
  npx github:typesheet/plugins check <file.csv|tsv|xlsx|json> [--sheet <0>] [--clean-out <clean.csv>]
  npx github:typesheet/plugins pull <sheet-slug> [--format zod|ts|sql|py|json|csv|rows]
  npx github:typesheet/plugins connect

Examples:
  npx github:typesheet/plugins codegen pipeline.csv --format zod
  npx github:typesheet/plugins codegen contracts.xlsx --format sql
  npx github:typesheet/plugins check onboarding.csv --clean-out clean.csv
  TYPESHEET_API_KEY=ts_live_... npx github:typesheet/plugins pull deal-diligence --format py
`)
}

function parseFlags(argv) {
  const positionals = []
  const flags = {}
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (arg.startsWith("--")) {
      const eq = arg.indexOf("=")
      if (eq !== -1) {
        flags[arg.slice(2, eq)] = arg.slice(eq + 1)
      } else {
        const next = argv[i + 1]
        if (next && !next.startsWith("--")) {
          flags[arg.slice(2)] = next
          i++
        } else {
          flags[arg.slice(2)] = true
        }
      }
    } else {
      positionals.push(arg)
    }
  }
  return { positionals, flags }
}

async function loadInputText(filePath, sheetFlag) {
  const resolved = path.resolve(process.cwd(), filePath)
  if (!fs.existsSync(resolved)) {
    throw new Error(`File not found: ${filePath}`)
  }
  if (/\.xlsx$/i.test(resolved)) {
    const buf = fs.readFileSync(resolved)
    const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength)
    const sheetIndex = sheetFlag !== undefined ? Number(sheetFlag) || 0 : 0
    const sheets = await listXlsxSheets(ab)
    const text = await xlsxToCsv(ab, { sheetIndex })
    return { text, baseName: path.basename(resolved, path.extname(resolved)), sheets }
  }
  return {
    text: fs.readFileSync(resolved, "utf8"),
    baseName: path.basename(resolved, path.extname(resolved)),
    sheets: [],
  }
}

async function run() {
  const args = process.argv.slice(2)
  if (args.length === 0 || args.includes("-h") || args.includes("--help")) {
    usage()
    return
  }
  if (args.includes("-v") || args.includes("--version")) {
    process.stdout.write("2.1.0\n")
    return
  }

  const cmd = args[0]
  const { positionals, flags } = parseFlags(args.slice(1))

  if (cmd === "connect") {
    process.stdout.write(`Typesheet Remote MCP Server (${MCP_URL})

Claude Code:
  claude mcp add --transport http --scope user typesheet ${MCP_URL}

Codex:
  codex mcp add typesheet --url ${MCP_URL}

Agent Skill (skills.sh):
  npx skills add typesheet/plugins

Cursor 1-click deep link:
  ${CURSOR_DEEPLINK}

VS Code 1-click deep link:
  ${VSCODE_DEEPLINK}

Try in browser (no account):
  https://typesheet.com/try
`)
    return
  }

  if (cmd === "codegen") {
    const file = positionals[0]
    if (!file) throw new Error("Provide a .csv, .tsv, .xlsx, or .json file path.")
    const format = String(flags.format || "zod").toLowerCase()
    const { text, baseName } = await loadInputText(file, flags.sheet)
    const name = typeof flags.name === "string" ? flags.name : baseName.replace(/[-_]+/g, " ")
    const columns = inferColumnsFromText(text)
    if (!columns.length) throw new Error("Could not infer columns from input file.")

    let out = ""
    if (format === "zod") out = toZod(name, columns)
    else if (format === "ts" || format === "typescript") out = toTypeScript(name, columns)
    else if (format === "sql" || format === "postgres") out = toSql(name, columns)
    else if (format === "py" || format === "pydantic") out = toPydantic(name, columns)
    else if (format === "json" || format === "jsonschema") out = `${JSON.stringify(toJsonSchema(name, columns), null, 2)}\n`
    else throw new Error(`Unknown --format "${format}". Expected zod, ts, sql, py, or json.`)

    process.stdout.write(out)
    return
  }

  if (cmd === "check") {
    const file = positionals[0]
    if (!file) throw new Error("Provide a .csv, .tsv, .xlsx, or .json file path.")
    const { text, sheets } = await loadInputText(file, flags.sheet)
    const columns = inferColumnsFromText(text)
    if (!columns.length) throw new Error("Could not infer columns from input file.")
    const res = validateStructuredImport(columns, text, path.basename(file))

    if (sheets.length > 1) {
      process.stdout.write(`Worksheets: ${sheets.map((s) => `[${s.index}] ${s.name}`).join(", ")}\n`)
    }
    process.stdout.write(`Inferred schema (${columns.length} columns):\n`)
    for (const col of columns) {
      const tags = [col.required ? "required" : null, col.unique ? "unique" : null].filter(Boolean)
      process.stdout.write(`  - ${col.label} (${col.key}): ${COLUMN_KIND_LABEL[col.kind]}${tags.length ? ` [${tags.join(", ")}]` : ""}\n`)
    }
    process.stdout.write(`\nValidation: ${res.validRows.length} valid, ${res.rejectedRows.length} quarantined\n`)

    if (typeof flags["clean-out"] === "string") {
      const cleanCsv = toCsv(
        columns,
        res.validRows.map((r) => r.data),
      )
      fs.writeFileSync(path.resolve(process.cwd(), flags["clean-out"]), `${cleanCsv}\n`)
      process.stdout.write(`Wrote ${res.validRows.length} clean rows to ${flags["clean-out"]}\n`)
    }

    if (res.rejectedRows.length > 0) {
      process.stdout.write("\nQuarantined rows:\n")
      for (const r of res.rejectedRows.slice(0, 25)) {
        const details = Object.entries(r.findings)
          .map(([k, msg]) => `${k}: ${msg} (got ${JSON.stringify(r.raw[k] ?? "")})`)
          .join("; ")
        process.stdout.write(`  Row ${r.rowNumber}: ${details}\n`)
      }
      process.exitCode = 1
    }
    return
  }

  if (cmd === "pull") {
    const slug = positionals[0]
    if (!slug) throw new Error("Provide a sheet slug (e.g. deal-diligence-abc).")
    const apiKey = process.env.TYPESHEET_API_KEY
    if (!apiKey) throw new Error("Set TYPESHEET_API_KEY=ts_live_... to pull from a private Typesheet workspace.")
    const format = String(flags.format || "zod").toLowerCase()
    const base = (process.env.TYPESHEET_ORIGIN || "https://typesheet.com").replace(/\/$/, "")
    const url = `${base}/api/tables/${encodeURIComponent(slug)}/export?format=${encodeURIComponent(format)}`
    const res = await fetch(url, { headers: { authorization: `Bearer ${apiKey}` } })
    const body = await res.text()
    if (!res.ok) throw new Error(`HTTP ${res.status}: ${body}`)
    process.stdout.write(body.endsWith("\n") ? body : `${body}\n`)
    return
  }

  throw new Error(`Unknown command "${cmd}". Run with --help for usage.`)
}

run().catch((err) => {
  process.stderr.write(`typesheet: ${err instanceof Error ? err.message : String(err)}\n`)
  process.exit(1)
})
