# Issue tracker: GitHub

Issues and specs for this repo live as GitHub issues in `HamieScripts/tacticus-guild`. Use the `gh` CLI for all operations.

## Conventions

- **Create an issue**: `gh issue create --title "..." --body "..."`
- **Read an issue**: `gh issue view <number> --json number,title,body,labels,comments`
- **List issues**: `gh issue list --state open --json number,title,body,labels,comments`
- **Comment on an issue**: `gh issue comment <number> --body "..."`
- **Apply / remove labels**: `gh issue edit <number> --add-label "..."` / `--remove-label "..."`
- **Close an issue**: post the explanation with `gh issue comment`, then `gh issue close <number>`
- **Make an issue a sub-issue**: `gh issue create --parent <parent> ...` or `gh issue edit <parent> --add-sub-issue <child>`
- **Blocking**: use `gh issue edit <child> --add-blocked-by <blocker>` when supported; otherwise put `Blocked by: #<n>` at the top of the child body.

Infer the repo from `git remote -v`; `gh` uses the origin repository inside this clone.

## Pull requests as a triage surface

**PRs as a request surface: no.**

When set to `yes`, external PRs should be triaged through the same labels and states as issues using `gh pr`.

## When a skill says "publish to the issue tracker"

Create a GitHub issue.

## When a skill says "fetch the relevant ticket"

Read it with `gh issue view <number> --json number,title,body,labels,comments`.
