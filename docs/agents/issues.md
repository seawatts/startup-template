# Issues

An open issue is the handover to a session that has never seen it. That session should be able to start on step 1 without asking Chris again, searching the code for the right file or repeating research.

`bun issues:new "<title>" <body.md> <label,label>` files one and refuses it when a part is missing. `bun issues:check` lists what every open issue lacks; `bun issues:check 12` reads one. The empty form is [work.md](../../.github/ISSUE_TEMPLATE/work.md).

## The parts

Two lines first, then four headings spelled exactly like this:

| Part | What goes in it |
| --- | --- |
| `**Status:**` | `Ready` (start now), `Backlog` (kept on purpose, not next), `Needs Chris: <the question, or the step only Chris can take>`, or `Blocked: <on what>`. |
| `**Runs in:**` | `cloud`, `Mac` (simulator, captures, device), `cloud and Mac`, or `browser` (a dashboard, by computer use). |
| `## Problem` | What a user or a developer sees, on which screen or command, since when and how often. Who asked and the date, if someone did. |
| `## What we know` | Everything already found out: the cause, or the causes ruled out and how; the files and names to open; numbers with their date; what already merged; decisions with their date; each mockup, report and picture. |
| `## Plan` | Numbered steps, each naming its files and small enough to check. The first says where to start. End with what is out of scope. |
| `## Done when` | What is true at the end, each with its proof: the test and its name, the command, or the screen, size and appearance to capture. |

- Labels: one `priority:` and at least one `area:`, plus `bug`, `enhancement` or `epic` where it fits.
- Say what is a guess. "Likely" with a reason saves time; a wrong certainty costs a session.
- Name code by file and symbol. A line number is a hint that goes stale, so never give one alone.
- A picture or mockup is linked and also described in a sentence, since the next session may not be able to open it. Pictures live in the project's files (`/mnt/project-files/<topic>/`) or in an artifact; name the project memory note that has more.
- Numbers from production are shares, times and changes. Nothing in an issue is private: no customer data, user counts, internal ids, database refs or words from a feedback note, and never an unfixed security finding ([public text](public-references.md)). Those stay in the project.
- An `epic` uses the same parts: what is done and what is left, with the open issues as its plan.
- End the text with the Claude Code footer (`issues:new` adds it).

## While it is open

- Work that stops partway edits the issue: what was tried and learned goes under What we know, and the Plan starts at the next step. The body is the current truth; a comment alone gets missed.
- Read the code before trusting an older issue, and correct the issue when it is wrong.
- One pull request finishes one issue and says so ([merging](merging.md#the-issue-line)). An issue too big for that is split, or shipped in steps with `Refs #N: <what is left>`.

## Closing

- The merge closes it (`bun pr:merge`). By hand, close only with a comment that names what finished it: the pull request, and the test or screen that shows it.
- Superseded or decided against: close as not planned with the decision and its date. Old or doubtful alone is no reason: ask Chris.
