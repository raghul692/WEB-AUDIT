"""Dollar-quote and comment-aware PostgreSQL SQL statement splitter for asyncpg/Alembic."""

from __future__ import annotations

import re

_DOLLAR_TAG_RE = re.compile(r"\$[A-Za-z_][A-Za-z0-9_]*\$|\$\$")


def split_sql_statements(sql_text: str) -> list[str]:
    """Split a PostgreSQL script into individual executable statements."""
    statements: list[str] = []
    buf: list[str] = []
    i = 0
    n = len(sql_text)
    in_single = False
    in_line_comment = False
    in_block_comment = False
    dollar_tag: str | None = None

    while i < n:
        ch = sql_text[i]
        nxt = sql_text[i + 1] if i + 1 < n else ""

        if in_line_comment:
            buf.append(ch)
            if ch == "\n":
                in_line_comment = False
            i += 1
            continue

        if in_block_comment:
            buf.append(ch)
            if ch == "*" and nxt == "/":
                buf.append(nxt)
                i += 2
                in_block_comment = False
                continue
            i += 1
            continue

        if dollar_tag is not None:
            if sql_text.startswith(dollar_tag, i):
                buf.append(dollar_tag)
                i += len(dollar_tag)
                dollar_tag = None
                continue
            buf.append(ch)
            i += 1
            continue

        if in_single:
            buf.append(ch)
            if ch == "'" and nxt == "'":
                buf.append(nxt)
                i += 2
                continue
            if ch == "'":
                in_single = False
            i += 1
            continue

        if ch == "-" and nxt == "-":
            buf.append("--")
            i += 2
            in_line_comment = True
            continue

        if ch == "/" and nxt == "*":
            buf.append("/*")
            i += 2
            in_block_comment = True
            continue

        if ch == "'":
            buf.append(ch)
            in_single = True
            i += 1
            continue

        if ch == "$":
            m = _DOLLAR_TAG_RE.match(sql_text, i)
            if m:
                tag = m.group(0)
                buf.append(tag)
                i += len(tag)
                dollar_tag = tag
                continue

        if ch == ";":
            stmt = "".join(buf).strip()
            if _has_executable_sql(stmt):
                statements.append(stmt)
            buf = []
            i += 1
            continue

        buf.append(ch)
        i += 1

    tail = "".join(buf).strip()
    if _has_executable_sql(tail):
        statements.append(tail)
    return statements


def _has_executable_sql(stmt: str) -> bool:
    for line in stmt.splitlines():
        stripped = line.strip()
        if stripped and not stripped.startswith("--"):
            return True
    return False
