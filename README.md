# @omega123/pi-compact-transcript

This fork of Alan Hagedorn’s [pi-compact-transcript](https://github.com/avhagedorn/pi-compact-transcript) adds compact previews for operations inside Codemode scripts.

A compact transcript extension for [pi](https://pi.dev). 

## With the extension

<img width="2131" height="552" alt="With the extension" src="assets/with-extension.png" />

## Without the extension

<img width="2135" height="1275" alt="image" src="https://github.com/user-attachments/assets/b6fe8d3b-9170-435c-b353-98a6aa84fe7b" />

What it does:

- Highlights agent commentary with an accent-colored left rail and a blank line before the tools below it, preserving Markdown formatting. Final answers stay unframed.
- Shows one line for a running or successful call. The status diamond `◆` blinks gray while the tool runs. It turns green on success or red on failure. Durations show at a second or longer.
- Shows the reason for a failure on a separate line so a long command cannot hide it. The labels distinguish `USAGE LIMIT`, `RATE LIMITED`, `DENIED`, `BLOCKED`, `CANCELLED`, and `FAILED`.
- Consecutive uses of the same tool coalesce into a single row, e.g. `◆ 4× read src/foo.ts {12 lines · 8s}`. Edit and write previews show git-style counts such as `{+3/-1}` and `{+42/-0}` with additions in green and deletions in red; no diff content is rendered. Failed tools always get their own visible row.
- For runs with at least two calls, the summary counts blocked calls separately, for example `Read 6 files, ran 3 commands, 2 blocked, 1 failed · 42s`. A blocked call does not count as work that ran or as a failure.
- Suppresses `Thinking...` markers when thinking is hidden.
- Works with custom/external tools from other extensions; unknown tools preview their most meaningful string argument (command, code, query, path, url, ...) instead of raw JSON.
- Expanded tool output still uses pi's original renderer, so pi's normal tool expansion works when details matter.

## Repeated failures

If consecutive calls fail for the same reason, each action stays visible. One notice below the last action gives the count and the reason. For example, if Auto Mode cannot assess two calls because Codex reached its usage limit, neither tool runs:

```text
◆ Agent Record durable assistant decisions
◆ $ pnpm exec prettier --write src/components/…
  └─ USAGE LIMIT  2 calls blocked. Codex usage limit reached.
```

Click an action to see its original result. A click on the shared notice expands the last action.

## Codemode

The compact view shows the operations inside a `codemode` script instead of the JavaScript. For example, if a script reads three files and then runs `git status`, the rows can look like this:

```text
◆ 3× read src/Booking.php
◆ $ git status
```

Expand any row to see the whole script and its output. Each script keeps its own groups. Failed and canceled operations stay visible even if the script succeeds. A `codemode` row appears when the script runs without an active operation or fails separately.

The run summary counts operations. It counts the script itself only if the script calls no tools or fails separately. When you reopen a session, Pi may lack the full arguments or results for an operation. In that case, the row can omit the path, output preview, or edit counts.

## Install

If you use the original extension, remove it before you install this fork. Both extensions modify the same transcript renderer.

```bash
pi install npm:@omega123/pi-compact-transcript
```

To try the fork for one run without installing it, use:

```bash
pi -e npm:@omega123/pi-compact-transcript
```

Reload or restart pi after installing:

```text
/reload
```

## Recommended settings

Works best with hidden thinking and no output padding — set in `~/.pi/agent/settings.json` or via `/settings`:

```json
{
  "hideThinkingBlock": true,
  "outputPad": 0
}
```

Thinking suppression only applies when `hideThinkingBlock` is on; with it off, pi renders thinking traces normally. Commentary styling works with either setting. A message is identified as commentary once it contains a tool call, so streaming text stays unframed until that tool call arrives.

## Default configuration

The default can be overridden without editing the extension source:

- User-wide: `~/.pi/agent/compact-transcript.json`
- Trusted project: `<project>/.pi/compact-transcript.json`

Example:

```json
{
  "enabled": true,
  "summaryStyle": "quote",
  "highlightToolActions": true
}
```

| Option | Values | Default | Description |
| --- | --- | --- | --- |
| `summaryStyle` | `"plain"`, `"quote"`, `"off"` | `"plain"` | Renders activity summaries as muted text or Markdown blockquotes, or hides them. |
| `highlightToolActions` | `true`, `false` | `false` | Bolds tool names and shell commands for easier scanning. |

Configuration is resolved in this order (highest priority first): current-session `/compact-transcript on|off`, trusted project configuration, user-wide configuration, then the built-in defaults (`enabled: true`, `summaryStyle: "plain"`, `highlightToolActions: false`). Project configuration is ignored unless Pi reports the project as trusted. Missing files, invalid JSON, and unsupported values are ignored and the next fallback is used. Session toggles remain stored in the existing session entries, and legacy mode values remain supported.

## Commands

```text
/compact-transcript          # toggle on/off
/compact-transcript on|off   # set explicitly
/compact-transcript status   # show current state
```

Toggling re-renders the visible transcript immediately — no reload needed. Write stats are always shown for completed writes. Pre-0.5 mode names (`balanced`, `aggressive`, `debug`, `disabled`) are accepted as legacy aliases for `on`/`off`.

## Notes

This extension changes display only — tool execution is still handled by pi and any other extensions that registered or override tools.

Compact rendering uses pi's public exported TUI components where available. Burst compaction and thinking suppression rely on pi's current TUI internals; if a future pi release changes those, the affected rows fall back to pi's normal rendering.
