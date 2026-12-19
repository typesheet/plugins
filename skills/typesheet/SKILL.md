---
name: typesheet
description: Use Typesheet whenever the user works with structured operational tables (deal diligence, vendor contracts, FP&A schedules, ARR waterfalls, SOC 2 vendor registers, invoice audits, agent evals), asks to read, query, aggregate, or extract cited rows into a sheet, or needs TypeScript, Zod, PostgreSQL DDL, Python Pydantic, JSON Schema, or CSV contracts. Reads the sheet's strict column schema first, attaches verbatim source citations to extracted cells, and stages row proposals for human diff approval instead of mutating live cells.
metadata:
  author: Typesheet
  version: "2.1.0"
  url: https://typesheet.com/docs/mcp
---

# Use Typesheet

Typesheet is the strictly typed spreadsheet built for agents and operators.
Every column enforces a real type (`Currency`, `Percent`, `Number`, `Date`,
`Select`, `URL`, `Email`, `Phone`, `Boolean`, `Text`), optional declarative
constraints (`unique`, `min`, `max`, `pattern`, `defaultValue`), and pure
computed formulas (`=ROUND(({actual} - {budget}) / {budget} * 100, 1)`).
Extracted cells carry verbatim source citations, and every agent write lands in
a review queue before touching live data.

Connect Typesheet's remote Streamable HTTP MCP server at
`https://typesheet.com/mcp/tables` (OAuth 2.1 with PKCE). If its tools are not
loaded yet, ask the user to connect it (`claude mcp add --transport http --scope user typesheet https://typesheet.com/mcp/tables`); never invent rows or schemas.

## Reading & Querying

1. **`list_tables`**: find the workspace's typed sheets and their exact `slug`, column count, row count, and pending proposal count. Never guess slugs.
2. **`get_table`**: inspect a sheet's strict column schema (types, options, required/unique/min/max/regex rules, and computed formulas), approved rows with `row_id`s and citations, and pending proposals.
3. **`query_rows`**: filter large sheets using `query`, exact `column` + `equals`, or structured `where` clauses (`eq`, `neq`, `gt`, `gte`, `lt`, `lte`, `contains`, `empty`, `not_empty`), sort (`sort_by`, `sort_dir`), and set `aggregate: true` for per-column `sum`, `avg`, `min`, `max`, and `filledPct`.
4. **`search` & `fetch`**: search across all workspace sheets and rows, and fetch full cited records by ID.

## Creating & Evolving Schemas

- **`create_table`**: spin up a new sheet from one of 12 starter templates (`diligence`, `contracts`, `fpa`, `evals`, `onboarding`, `soc2-vendors`, `arr-waterfall`, `invoices`, `cap-table`, `lead-routing`, `pricing-matrix`, `clinical-qa`) or custom typed columns, constraints, and formulas (up to 40 columns).
- **`alter_table`**: update a sheet's title, description, or column definitions (`columns` or `add_columns`).

## Proposing Cited Rows & Updates (Human-Gated)

Agents never overwrite approved cells silently:

- **`propose_row`**: validate a single candidate row against the strict schema and queue it for one-click approval.
- **`propose_rows`**: validate up to 50 candidate rows in one batch. Valid rows queue for review; invalid rows quarantine with exact per-column findings so you can repair and re-propose them.
- **`propose_update`**: stage partial cell updates for an existing `row_id` as an inline `old -> new` diff.
- **Always attach `citations`** for document-derived cells: `{ source, page, quote, url }` with an exact verbatim quote. Leave uncertain cells empty rather than guessing.
- Share the `reviewUrl` returned by the tool and clearly state that the diff is awaiting operator approval.

## Exporting Code Contracts

- **`export_types`**: compile any sheet directly into zero-dependency contracts:
  - `ts`: TypeScript interface (`readonly` on formula columns)
  - `zod`: Zod schema + inferred row type
  - `sql`: PostgreSQL `CREATE TABLE` with `NOT NULL`, `UNIQUE`, `DEFAULT`, and `CHECK` constraints
  - `py`: Python Pydantic v2 `BaseModel` with `Literal`, `date`, and `Field` constraints
  - `json`: JSON Schema (Draft 2020-12)
  - `csv`: RFC-4180 CSV with computed formula values

For local CSV, TSV, Excel (`.xlsx`), or JSON files on disk without an MCP session, you can also run:

```sh
npx github:typesheet/plugins codegen file.csv --format zod
npx github:typesheet/plugins check file.xlsx
```
