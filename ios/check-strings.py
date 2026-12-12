#!/usr/bin/env python3
"""Every string the app shows has Spanish in Localizable.xcstrings, and the catalog has no
strings the app no longer uses. Reads what the compiler extracted in a build run with
SWIFT_EMIT_LOC_STRINGS=YES; pass that build's derived data folder."""
import glob, json, pathlib, sys

derived = sys.argv[1]
keys = set()
for f in glob.glob(f"{derived}/Build/Intermediates.noindex/Cairn.build/**/*.stringsdata", recursive=True):
    if "UITests" in f:
        continue
    for entries in json.load(open(f)).get("tables", {}).values():
        keys.update(e["key"] for e in entries)
keys.discard("")
catalog = json.load(open(pathlib.Path(__file__).parent / "Cairn" / "Localizable.xcstrings"))["strings"]
missing = sorted(k for k in keys if k not in catalog or (not catalog[k].get("localizations", {}).get("es") and catalog[k].get("shouldTranslate", True)))
stale = sorted(set(catalog) - keys)
if not keys:
    sys.exit("No extracted strings found: was the build run with SWIFT_EMIT_LOC_STRINGS=YES?")
for k in missing:
    print(f"needs Spanish: {k!r}")
for k in stale:
    print(f"no longer used: {k!r}")
sys.exit(1 if missing or stale else 0)
