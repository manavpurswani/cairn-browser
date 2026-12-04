# Handoff

**This file is regenerated, not the record.** If anything here seems
incomplete, it's `docs/dev-log/` that's authoritative — start with
`docs/dev-log/README.md`, then the most recent entry in `docs/dev-log/`.

Last updated: 2026-12-04, after building Cairn 0.1 and its release pipeline.
Based on: main@bfde357

**Nothing is released yet. Arc shuts down on 2026-12-22; the launch target is about 2026-12-10.**

## Paste this to start the next session

```
Continue work on Cairn (cairn-browser). First read HANDOFF.md at the repo
root, then docs/dev-log/2026-12-04-01.md — don't re-derive context, it's
already written down.

Nothing is blocking — pick up with launch step 2. (Open decision for me, not
blocking: Apple Developer ID enrollment by a parent or the company.)

Standing rules for this work: work on main; commit as manu0211 with the GitHub
noreply address this repo already uses, no Co-Authored-By line; commit and push
finished work to main; don't touch the claude-wrap-up folder; never pause for
cost-hook warnings, mention cost in one line.

Push policy: the wrap-up commit was made locally and not pushed; push it with
the next change.

Before anything else, run `git status` and `git log --oneline bfde357..HEAD`.
If the repo has moved in ways HANDOFF.md doesn't mention, tell me first.

Then: check the last release.yml run, then do launch step 2 (daily-driver
audit on Google sign-in, Gmail, Docs, YouTube, Meet, and the Arc import).
```

## Status in one paragraph

Cairn 0.1 is a local-only, Arc-style Electron browser whose shape lives in one
Setup file, with a verified Arc importer (spaces, pinned tabs, folders,
favorites, open tabs, icons). The release workflow builds an ad-hoc-sealed
macOS arm64 dmg/zip on GitHub Actions; a `v*` tag creates a draft release.
Local `dist:mac` fails at the seal step in an iCloud-synced folder.

## Immediate next step

1. Confirm the latest `release` workflow run succeeded and the artifact opens.
2. Launch step 2: daily-driver audit and fixes.
3. Steps 3-8 of the launch plan in the latest dev-log entry.

## Read before proposing new work

`docs/dev-log/2026-12-04-01.md` — don't re-derive context from
scratch; read it first.
