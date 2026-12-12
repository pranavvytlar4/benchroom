# GitHub Auto-Sync Rule

Whenever you complete any requested code, schema, UI, or configuration changes in this workspace:

1. Verify the changes pass checks (`pnpm.cmd run typecheck`, `pnpm.cmd run lint`, `pnpm.cmd test`).
2. Check `git status --short` to ensure no secrets (`.env*`, credentials, keys) or unintended temporary files will be staged.
3. Automatically stage, commit with a concise descriptive message, and push to `origin main` so GitHub and Vercel update automatically after every change.

Skip committing/pushing if no files were modified (read-only questions), if checks fail, or if the user asks not to push.
