# Automatic code review

Every pull request (PR) gets two automatic looks before Shawn decides whether
to merge it:

| Check | Question it answers | How |
|---|---|---|
| **CI** (`ci.yml`) | Does it still work the way the tests expect? | Fixed rules: lint, types, tests, build. Same answer every time. |
| **Code review** (`code-review.yml`) | Did we miss something nobody wrote a test for? | A fresh Claude reads the changes and gives an opinion. |

The reviewer starts with no memory of writing the code, so it isn't attached
to it. That is the same reason teams ask a colleague to review their work.

## Reading a review

The review is one comment on the PR, updated each time new code is pushed.

- **The comment is what matters, not the check mark.** Green means "the review
  finished", even if it found something. Red means "the review couldn't run".
- **It is advice.** It can miss real problems and it can be wrong. For each
  finding, either fix it or decide it doesn't matter, then merge.
- It looks only for bugs, security problems and privacy problems, not style.

## Setting it up (once)

The reviewer needs a key to use Claude. This one uses your Claude plan, so
there is no separate bill, but each review counts toward your plan's usage
limits. (If you've turned on "usage credits" in your Claude settings, reviews
past those limits would use them.) It needs a paid plan (Pro or higher).

1. On your Mac, open **Terminal**. If you don't have Claude Code yet, install it:

   ```bash
   curl -fsSL https://claude.ai/install.sh | bash
   ```

   Then open a new Terminal window.

2. Run this, and approve it in the browser window that opens:

   ```bash
   claude setup-token
   ```

   It prints a long key. Treat it like a password: don't put it in a chat, a
   file, or a screenshot.

3. On GitHub, open the repository's **Settings → Secrets and variables →
   Actions** and press **New repository secret**.
   - Name: `CLAUDE_CODE_OAUTH_TOKEN`
   - Secret: paste the key
4. Open the PR's **Code review** check and press **Re-run jobs**.

The key lasts one year. When it runs out, reviews turn red: repeat steps 2 and
3, and use the secret's edit button to replace the old key.

## Why it's built this way

- **Secrets stay in GitHub.** GitHub encrypts them, hides them in logs, and
  never shows them again, even to you.
- **PRs from strangers aren't reviewed.** The repository is public, so anyone
  can propose a change from their own copy (a "fork"). GitHub doesn't give
  those PRs our secrets, and the workflow skips them too.
- **The reviewer can only read.** It can't run commands or change code. It
  returns a list of findings, and a separate step posts them.
- **Findings are public,** like the rest of the repository. So the reviewer
  reports only problems the PR would add, not ones already in the live game.
- **It doesn't slow down deploys.** It runs on PRs, not on `main`, so Render
  still waits only for CI.

## Changing it

The reviewer's instructions are the `prompt` in
[`code-review.yml`](../.github/workflows/code-review.yml), in plain English.
To pause it, open the repository's **Actions** tab, choose **Code review**,
and pick **Disable workflow** from the "…" menu.
