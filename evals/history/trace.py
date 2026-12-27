#!/usr/bin/env python3
"""Print a Claude Code transcript as a short readable trace.

usage: trace.py <session.jsonl | session-id-prefix> [--from N] [--to N] [--width 400]
Each line is: index, role, text / tool call / tool result (cut to --width).
"""
import argparse, glob, json, os, re, sys

def blocks(o):
    m = o.get("message")
    c = m.get("content") if isinstance(m, dict) else None
    return [{"type": "text", "text": c}] if isinstance(c, str) else (c or [])

def result_text(b):
    c = b.get("content")
    return " ".join(x.get("text", "[image]") for x in c if isinstance(x, dict)) if isinstance(c, list) else str(c or "")

def main():
    a = argparse.ArgumentParser(); a.add_argument("session"); a.add_argument("--from", dest="lo", type=int, default=0)
    a.add_argument("--to", dest="hi", type=int, default=10**9); a.add_argument("--width", type=int, default=400)
    a = a.parse_args()
    path = a.session
    if not os.path.exists(path):
        hits = glob.glob(os.path.expanduser(f"~/.claude/projects/*/{path}*.jsonl"))
        if not hits: sys.exit(f"no session matches {path}")
        path = hits[0]
    one = lambda s: re.sub(r"\s+", " ", s)[: a.width]
    for i, line in enumerate(open(path, errors="ignore")):
        if not a.lo <= i <= a.hi: continue
        try: o = json.loads(line)
        except ValueError: continue
        if o.get("type") not in ("user", "assistant") or o.get("isMeta"): continue
        for b in blocks(o):
            t = b.get("type")
            if t == "text" and b["text"].strip(): print(i, "USER " if o["type"] == "user" else "AGENT", one(b["text"]))
            elif t == "tool_use": print(i, "CALL ", b["name"], one(json.dumps(b["input"])))
            elif t == "tool_result": print(i, "ERR  " if b.get("is_error") else "  -> ", one(result_text(b)))
main()
