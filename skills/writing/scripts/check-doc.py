#!/usr/bin/env python3
"""Report-only mechanical checker for Markdown documents.

Usage:
    python3 check-doc.py <file.md> [--no-render] [--puppeteer-config PATH]

Prints one finding per line as `<file>:<line>: [<check>] <excerpt>`, then a
per-check count. Exits 0 when nothing was found and 1 otherwise. It never
modifies the input. Python 3 standard library only; Mermaid rendering needs
`npx` (Node.js) and downloads @mermaid-js/mermaid-cli on first use.

Checks (all skip fenced code blocks and inline code unless noted):
  anchor          `](#anchor)` links that match no heading (GitHub-style slugs)
  section-ref     "section 4.2" style references to a number no numbered
                  heading has (skipped when the document has no numbered headings)
  ticket-link     ticket keys such as ABC-123 that are not part of a link
  bare-code       codes such as D07 or G1 whose first use has no parenthesised
                  expansion in the same sentence ("D07 (use X)" or "use X (D07)")
  snapshot-date   "as of <date>", "checked on <date>", "at the time of
                  writing", "last updated"
  banned-word     words and phrases the writing skill bans, including
                  machine-writing tells (idiom filler such as "fills the gap",
                  "at its core", "delve", "leverage", stock transitions such
                  as "in summary" or "as we saw earlier")
  discouraged-word  a warning, not a ban, with the reason: "automatically"
                  (state the mechanism), "robust" and "comprehensive" (name
                  what they cover), "provenance" (keep only for data lineage),
                  and inflated words such as "pivotal" or "empower"
  significance-tag  trailing participle or non-restrictive "which" clauses
                  that add import without a concrete subject (", highlighting
                  the need for X", ", ensuring consistency", ", enabling
                  faster iteration", ", which improves reliability")
  latex-arrow     `$\\rightarrow$`, `\\to` (checked everywhere, code included)
  title-case      headings of three or more words where every major word after
                  the first is capitalised (all-caps words, words with digits
                  or inner capitals, and short function words are ignored)
  mermaid         ```mermaid blocks that fail to render (unless --no-render)

Findings are hints, not verdicts: expect false positives (for example proper
nouns in headings, or codes defined in a table). Fix each finding or accept it
consciously.
"""

import argparse
import concurrent.futures
import os
import re
import shutil
import subprocess
import sys
import tempfile
import urllib.parse

MERMAID_CLI = "@mermaid-js/mermaid-cli@11.17.1"
RENDER_TIMEOUT = 180

BANNED = [
    r"simply", r"seamless(?:ly)?", r"under the hood", r"handles the rest",
    r"it is worth noting", r"it'?s worth noting", r"it is important to note",
    r"it'?s important to note", r"in this section we will",
    r"as we saw earlier", r"as mentioned earlier", r"now let'?s turn to",
    r"let'?s dive", r"needless to say", r"in summary", r"in conclusion",
    r"in today'?s [^.,;\n]{1,40}(?:world|landscape|market|environment)",
    # Machine-writing tells: idiom or filler standing in for a concrete verb.
    r"fills? the gap", r"bridges? the gap", r"comes into play", r"at its core",
    r"tells? a story", r"plays? a (?:key|crucial|vital) role",
    r"game[- ]changer", r"key takeaways?", r"testament to", r"tapestry",
    r"cornerstone", r"beacon of", r"realm of",
    r"navigate the (?:landscape|complexities)", r"ever-evolving",
    r"cutting-edge", r"state[- ]of[- ]the[- ]art",
    r"unlock the (?:power|potential)", r"myriad of", r"plethora of",
    r"delve", r"streamline", r"utiliz(?:e|es|ed|ing)",
    r"there is no reason not to",
    r"not only[^.;:\n]{0,80}but also",
    r"underscor(?:e|es|ed|ing)", r"leverag(?:e|es|ed|ing)",
]
# Warnings: each corpus has legitimate uses, so the writer decides.
DISCOURAGED = {
    r"automatically": "state the mechanism",
    r"robust": "name what it covers, or keep it for a defined statistical term",
    r"comprehensive": "name what it covers",
    r"provenance": "use source or origin unless it names a data-lineage concept",
    r"pivotal": "name the concrete effect or say important",
    r"paramount": "say what matters most and why",
    r"facilitate": "use a plain verb such as help or allow",
    r"empower": "name the action the person can take",
}
# Trailing participle or non-restrictive "which" clauses a model bolts onto a
# sentence to add import: ", highlighting the need for X", ", ensuring
# consistency", ", enabling ...", ", which improves reliability".
SIGNIFICANCE_TAG = re.compile(
    r"(?:,\s*|;\s*|[\u2014\u2013]\s*|--\s+)"
    r"(?:(?:thereby\s+|further\s+|ultimately\s+)?"
    r"(?:highlight|underscor|emphasiz|ensur|enabl|allow|showcas|reflect|"
    r"demonstrat|signal|indicat|provid|offer|creat|foster|driv|help|"
    r"eliminat|prevent|reduc|increas|improv|simplif|keep|leav|let|"
    r"yield|unlock|sav|cut|mak)\w*ing\b"
    r"|which\s+(?:ensures?|enables?|allows?|helps?|highlights?|"
    r"underscores?|demonstrates?|provides?|creates?|guarantees?)\b)"
    r"[^.;:,]*",
    re.I,
)

MONTHS = (r"(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|"
          r"july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|"
          r"dec(?:ember)?)")
DATE = (r"(?:\d{4}-\d{2}-\d{2}|\d{1,2}/\d{1,2}/\d{2,4}|"
        rf"(?:\d{{1,2}}(?:st|nd|rd|th)?\s+(?:of\s+)?)?{MONTHS}\b|\d{{4}}\b)")
SNAPSHOT = [
    re.compile(rf"\b(?:as of|checked on)\s+(?:the\s+)?{DATE}", re.I),
    re.compile(r"\bat the time of writing\b", re.I),
    re.compile(r"\blast updated\b", re.I),
]

# Uppercase prefixes that look like ticket keys but are standards or formats.
TICKET_IGNORE = {
    "UTF", "ISO", "SHA", "RFC", "HTTP", "HTTPS", "TLS", "SSL", "AES", "RSA",
    "MD", "TCP", "UDP", "IPV", "GPT", "HS", "RS", "ES", "PKCS", "CVE", "CWE",
    "X", "UTC", "GMT", "COVID", "ECMA", "IEEE", "POSIX", "RAID", "WPA",
}
TICKET_RE = re.compile(r"\b[A-Z][A-Z0-9]+-\d+\b")

# Single-letter codes that are common and self-explanatory.
CODE_RE = re.compile(r"\b[A-Z]\d{1,3}\b")
CODE_IGNORE = {f"H{i}" for i in range(1, 7)} | {
    "A4", "S3", "P50", "P90", "P95", "P99", "P999", "V1", "V2", "V3", "K8",
}

MINOR = {
    "a", "an", "the", "and", "or", "but", "nor", "of", "in", "on", "at", "to",
    "for", "with", "by", "from", "as", "vs", "via", "per", "is", "are", "be",
    "into", "onto", "over", "up", "off", "out", "so", "if", "than", "that",
}

CODE_SPAN = re.compile(r"(`+)(.+?)\1")
FENCE_OPEN = re.compile(r"^\s*(`{3,}|~{3,})\s*([^`]*)$")
HEADING = re.compile(r"^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$")
LINK_SPANS = [
    re.compile(r"\[[^\]]*\]\([^)]*\)"),
    re.compile(r"\[[^\]]*\]\[[^\]]*\]"),
    re.compile(r"<https?://[^>]+>"),
    re.compile(r"https?://[^\s)>\]]+"),
    re.compile(r"^\s*\[[^\]]+\]:\s*\S+"),
]
LATEX_ARROW = re.compile(
    r"\\(?:long)?(?:right|left|leftright)arrow\b|\\Rightarrow\b|\\to\b",
    re.I)
SECTION_REF = re.compile(
    r"\b[Ss]ections?\s+(\d+(?:\.\d+)*(?:\s*(?:,|and|or|to|&|[-–])\s*"
    r"\d+(?:\.\d+)*)*)")
NUMBERED = re.compile(r"^(\d+(?:\.\d+)*)\.?\s")


def blank_code(line):
    """Replace inline code spans with spaces, keeping column positions."""
    return CODE_SPAN.sub(lambda m: " " * len(m.group(0)), line)


def excerpt(line, start, end, before=25, after=45):
    a, b = max(0, start - before), min(len(line), end + after)
    return ("..." if a else "") + line[a:b].strip() + ("..." if b < len(line) else "")


def slugify(text):
    text = re.sub(r"!?\[([^\]]*)\]\([^)]*\)", r"\1", text)
    text = re.sub(r"<[^>]+>", "", text)
    text = text.strip().lower()
    text = re.sub(r"[^\w\- ]", "", text)
    return text.replace(" ", "-")


def parse(lines):
    """Return (in_fence flags, headings [(line, level, text)], mermaid blocks)."""
    in_fence = [False] * len(lines)
    headings, blocks = [], []
    fence = None  # (char, length, info, start_line, body)
    for i, line in enumerate(lines):
        if fence:
            in_fence[i] = True
            m = re.match(r"^\s*(`{3,}|~{3,})\s*$", line)
            if m and m.group(1)[0] == fence[0] and len(m.group(1)) >= fence[1]:
                if fence[2].lower().startswith("mermaid"):
                    blocks.append((fence[3], "\n".join(fence[4])))
                fence = None
            else:
                fence[4].append(line)
            continue
        m = FENCE_OPEN.match(line)
        if m:
            in_fence[i] = True
            fence = (m.group(1)[0], len(m.group(1)), m.group(2).strip(), i + 1, [])
            continue
        h = HEADING.match(line)
        if h:
            headings.append((i + 1, len(h.group(1)), h.group(2)))
    if fence and fence[2].lower().startswith("mermaid"):
        blocks.append((fence[3], "\n".join(fence[4])))
    return in_fence, headings, blocks


def check_anchors(lines, in_fence, headings, out):
    slugs, seen = set(), {}
    for _, _, text in headings:
        base = slugify(text)
        n = seen.get(base, 0)
        slugs.add(base if n == 0 else f"{base}-{n}")
        seen[base] = n + 1
    pat = re.compile(r"\]\(#([^)\s]*)\)|^\s*\[[^\]]+\]:\s*#(\S+)")
    for i, line in enumerate(lines):
        if in_fence[i]:
            continue
        masked = blank_code(line)
        for m in pat.finditer(masked):
            raw = m.group(1) if m.group(1) is not None else m.group(2)
            if urllib.parse.unquote(raw).lower() not in slugs:
                out.append((i + 1, "anchor", excerpt(line, m.start(), m.end())))


def check_section_refs(lines, in_fence, headings, out):
    numbers = set()
    for _, _, text in headings:
        m = NUMBERED.match(re.sub(r"[`*_]", "", text))
        if m:
            numbers.add(m.group(1))
    if not numbers:
        return
    for i, line in enumerate(lines):
        if in_fence[i]:
            continue
        masked = blank_code(line)
        for m in SECTION_REF.finditer(masked):
            for num in re.findall(r"\d+(?:\.\d+)*", m.group(1)):
                if num not in numbers:
                    out.append((i + 1, "section-ref",
                                f"section {num} has no numbered heading: "
                                + excerpt(line, m.start(), m.end(), 10, 10)))


def link_ranges(masked):
    ranges = []
    for pat in LINK_SPANS:
        ranges += [(m.start(), m.end()) for m in pat.finditer(masked)]
    return ranges


def check_tickets(lines, in_fence, out):
    for i, line in enumerate(lines):
        if in_fence[i]:
            continue
        masked = blank_code(line)
        ranges = None
        for m in TICKET_RE.finditer(masked):
            prefix = re.match(r"[A-Z][A-Z0-9]*", m.group(0)).group(0)
            if prefix in TICKET_IGNORE:
                continue
            if ranges is None:
                ranges = link_ranges(masked)
            if not any(a <= m.start() and m.end() <= b for a, b in ranges):
                out.append((i + 1, "ticket-link", excerpt(line, m.start(), m.end())))


def sentence_tail(masked, end):
    """Text after `end` up to the end of the sentence, table cell or line."""
    tail = masked[end:]
    m = re.search(r"[.!?](?:\s|$)|\|", tail)
    return tail[:m.start()] if m else tail


def check_codes(lines, in_fence, out):
    seen = set()
    for i, line in enumerate(lines):
        if in_fence[i]:
            continue
        masked = blank_code(line)
        for m in CODE_RE.finditer(masked):
            code = m.group(0)
            if code in CODE_IGNORE or code in seen:
                continue
            seen.add(code)  # judge the first use only: that is where it must be defined
            tail = sentence_tail(masked, m.end())
            # Accepted forms: "D07 (use X)" and "use X (D07)".
            expanded_after = re.match(r"[\s*_:,]*\(", tail) is not None
            expanded_before = (masked[:m.start()].rstrip(" *_").endswith("(")
                               and masked[m.end():m.end() + 1] in (")", ",", ";"))
            if not (expanded_after or expanded_before):
                out.append((i + 1, "bare-code",
                            f"{code} first used without a parenthesised expansion: "
                            + excerpt(line, m.start(), m.end(), 20, 30)))


def check_phrases(lines, in_fence, out):
    banned = re.compile(r"\b(?:" + "|".join(BANNED) + r")\b", re.I)
    for i, line in enumerate(lines):
        if in_fence[i]:
            continue
        masked = blank_code(line)
        for m in SNAPSHOT_ITER(masked):
            out.append((i + 1, "snapshot-date", excerpt(line, m.start(), m.end())))
        for m in banned.finditer(masked):
            out.append((i + 1, "banned-word", excerpt(line, m.start(), m.end())))
        for pat, why in DISCOURAGED.items():
            for m in re.finditer(rf"\b{pat}(?:ly)?\b", masked, re.I):
                out.append((i + 1, "discouraged-word",
                            f"{m.group(0)}: {why}: "
                            + excerpt(line, m.start(), m.end(), 10, 30)))
        for m in SIGNIFICANCE_TAG.finditer(masked):
            out.append((i + 1, "significance-tag",
                        "trailing participle clause: "
                        + excerpt(line, m.start(), m.end(), 0, 0)))


def SNAPSHOT_ITER(text):
    for pat in SNAPSHOT:
        yield from pat.finditer(text)


def check_arrows(lines, out):
    for i, line in enumerate(lines):
        for m in LATEX_ARROW.finditer(line):
            out.append((i + 1, "latex-arrow", excerpt(line, m.start(), m.end())))


def check_title_case(headings, out):
    for lineno, _, text in headings:
        plain = blank_code(re.sub(r"!?\[([^\]]*)\]\([^)]*\)", r"\1", text))
        plain = NUMBERED.sub("", plain.replace("*", "").replace("_", " ").strip())
        words = re.findall(r"[A-Za-z0-9][A-Za-z0-9'’./-]*", plain)
        if len(words) < 3:
            continue
        major = []
        for w in words[1:]:
            if w.lower() in MINOR:
                continue
            if any(c.isdigit() for c in w):
                continue
            if w.isupper() and len(w) > 1:
                continue
            if any(c.isupper() for c in w[1:]):
                continue
            major.append(w)
        if len(major) >= 2 and all(w[0].isupper() for w in major):
            out.append((lineno, "title-case", text))


def first_error_line(text):
    lines = [l.strip() for l in text.splitlines() if l.strip()]
    for l in lines:
        if re.search(r"error|failed|invalid", l, re.I):
            return l
    return lines[0] if lines else "render failed with no output"


def render_block(npx, tmp, idx, start, code, pptr):
    src = os.path.join(tmp, f"block{idx}.mmd")
    dst = os.path.join(tmp, f"block{idx}.svg")
    with open(src, "w", encoding="utf-8") as f:
        f.write(code + "\n")
    cmd = [npx, "-y", MERMAID_CLI, "-i", src, "-o", dst]
    if pptr:
        cmd += ["-p", pptr]
    try:
        r = subprocess.run(cmd, capture_output=True, text=True, timeout=RENDER_TIMEOUT,
                           stdin=subprocess.DEVNULL)
    except subprocess.TimeoutExpired:
        return (start, "mermaid", f"render timed out after {RENDER_TIMEOUT}s")
    if r.returncode != 0 or not os.path.exists(dst):
        return (start, "mermaid", first_error_line(r.stderr + "\n" + r.stdout))
    return None


def check_mermaid(blocks, pptr, out):
    if not blocks:
        return
    npx = shutil.which("npx")
    if not npx:
        out.append((blocks[0][0], "mermaid-skipped",
                    "npx not found; Mermaid blocks were not rendered"))
        return
    with tempfile.TemporaryDirectory() as tmp:
        # Warm the npx cache once so parallel runs do not race on the download.
        first = render_block(npx, tmp, 0, *blocks[0], pptr)
        results = [first]
        with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
            futures = [pool.submit(render_block, npx, tmp, i, s, c, pptr)
                       for i, (s, c) in enumerate(blocks) if i > 0]
            results += [f.result() for f in futures]
    out.extend(r for r in results if r)


def main():
    ap = argparse.ArgumentParser(description="Report-only Markdown checker.")
    ap.add_argument("file")
    ap.add_argument("--no-render", action="store_true", help="skip Mermaid rendering")
    ap.add_argument("--puppeteer-config", metavar="PATH",
                    help="puppeteer config JSON passed to mermaid-cli with -p")
    args = ap.parse_args()

    with open(args.file, encoding="utf-8") as f:
        lines = f.read().splitlines()

    in_fence, headings, blocks = parse(lines)
    out = []
    check_anchors(lines, in_fence, headings, out)
    check_section_refs(lines, in_fence, headings, out)
    check_tickets(lines, in_fence, out)
    check_codes(lines, in_fence, out)
    check_phrases(lines, in_fence, out)
    check_arrows(lines, out)
    check_title_case(headings, out)
    if not args.no_render:
        check_mermaid(blocks, args.puppeteer_config, out)

    out.sort(key=lambda f: (f[0], f[1]))
    for lineno, check, text in out:
        print(f"{args.file}:{lineno}: [{check}] {text}")
    if out:
        counts = {}
        for _, check, _ in out:
            counts[check] = counts.get(check, 0) + 1
        print("\n" + ", ".join(f"{k}: {v}" for k, v in sorted(counts.items()))
              + f" (total {len(out)})")
        return 1
    print("No findings.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
