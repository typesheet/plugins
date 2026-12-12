---
name: typesheet
description: Use Typesheet whenever the user works with structured data they keep on Typesheet (deal pipelines, invoices, vendor lists, any typed sheet), asks you to read, filter or extract rows into one of their sheets, or needs TypeScript or JSON Schema types for one. Reads the sheet's strict column schema first, cites sources for every extracted cell, and proposes rows for human approval instead of writing them.
metadata:
  author: Typesheet
  version: "2.0.0"
  url: https://typesheet.com/docs/mcp
---

# Use Typesheet

Typesheet is a strictly typed spreadsheet built for agents and operators.
Every column has a real type (Text, Number, Currency, Percent, Date, Select,
URL, Boolean), extracted cells carry a source citation, and every agent write
lands in a review queue before it touches live data. The sheet's schema is the
source of truth: match it exactly, and never guess a value it can't hold.

This Skill needs Typesheet's MCP server connected (`https://typesheet.com/mcp/tables`).
If its tools (`list_tables`, `get_table`, ...) aren't loaded, ask the user to
connect it; don't invent rows or schemas.

## Reading

1. Call `list_tables` to find the sheet and its slug. Don't guess slugs.
2. Call `get_table` with the slug to read its columns (key, type, options,
   required) and rows before you use or summarize the data.
3. Use `query_rows` to filter by text (`query`) or by an exact column value
   (`column` and `equals`) instead of reading every row when the sheet is large.
4. When code needs the sheet's shape, call `export_types` (`format`: `ts` for a
   TypeScript interface, `json` for JSON Schema) and use it as is.

## Writing

You never edit a sheet directly. To add data, call `propose_row`:

- `sheet`: the slug; `data`: a map of column keys to typed values; `source`:
  the document or URL it came from.
- Give `citations` for each extracted cell: `{ source, quote, page, url }`,
  with the quote verbatim from the source. Leave a cell out rather than guess.
- Match every column's type and options. If the row is rejected, read each
  finding, fix the values, and propose again.
- Tell the user the row is waiting for their approval, with the review link
  the tool returns. Never say it's in the sheet until they approve it.
