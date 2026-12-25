# Project Plan: Holiday Face-Off

_Last updated: 2026-12-13. This is a living document: we change it with a PR
whenever the plan changes._

## 1. Goal

Build a survey-style party game we can play with family and friends over the
holidays, as close to the classic TV gameplay as we can, with our **own** name,
questions and look.

Just as important: **learn the whole lifecycle** of a real software project,
from idea to planning, version control, reviews, automated checks, deployment
and real users.

### What "done" looks like for the first version (MVP)

- A family gathers around a TV. The TV shows a game board and a room code.
- Everyone opens a URL on their phone, types the room code and their name, and
  picks a team.
- A host runs a full game: face-off, guessing rounds, strikes, steals and
  scoring, until one family wins.

## 2. Game rules we will implement

These are the familiar survey-game mechanics. Questions are written by us.

### Setup
- Two teams ("families"), usually 3 to 5 players each.
- Each question comes with a list of answers from a survey of 100 people, with
  how many people gave each answer (e.g. "Something you bring to a picnic":
  Sandwiches 32, Blanket 21, Drinks 15, ...). Usually 4 to 8 answers.

### A round
1. **Face-off.** One player from each team steps up. The question is shown.
   The first to **buzz in** (on their phone) answers.
   - If it's the #1 answer, their team wins control.
   - Otherwise the other player answers too; the higher-ranked answer wins.
   - If neither answer is on the board, the next pair of players tries.
2. **Pass or play.** The team that won the face-off chooses to play the
   question or pass it to the other team.
3. **Guessing.** Players on the team in control answer one at a time.
   - Correct answers are **revealed** on the board and their points go into
     the round's **bank**.
   - Wrong answers get a **strike**. **Three strikes** and control passes.
4. **Steal.** After three strikes, the other team gets **one** guess to steal.
   - If they find a remaining answer, they win the whole bank.
   - If not, the original team keeps the bank.
5. If the team in control reveals every answer, they win the bank.
6. Remaining answers are revealed to the room for fun (no points).

### Scoring and rounds
- Rounds 1 and 2: points x1. Round 3: x2. Round 4 and after: x3 (the classic
  "double / triple" format). Multipliers are configurable.
- First team to **300 points** wins the game (configurable).

### Bonus round (later milestone): "Fast Round"
- Two players from the winning team answer 5 quick questions against a timer.
- Player 2 can't repeat Player 1's answers.
- Reach 200 combined points to win the bonus.

### How answers are judged
Typing on a phone is messy ("sandwhich", "a sandwich", "subs"). For the MVP
the **host decides**: the host's screen shows what the player said, and the host
taps the matching answer or "strike".

**Phones are an optional extra.** While a person hosts as usual, the player
whose turn it is can also say (or type) their answer on their own phone:

1. Their browser turns speech into text, and the phone shows what it heard for
   2.5 seconds, so a mishearing can be fixed.
2. The server matches the text to the board (`src/lib/judge.ts`). Filler words,
   plurals and typing mistakes don't matter, and
   `src/data/accepted-answers.json` lists other wordings for each answer.
   `src/data/similar-words.json` knows words with the same meaning.
3. If it's certain, the answer is revealed. If it isn't, the host sees what was
   said and the closest answer, and decides. The game never gives a strike by
   itself, and the host never has to wait for a phone.

**The game can also host itself** (the host turns it on in the lobby). Then:

1. Every answer comes from the phones. Words with the same meaning count, and
   if an answer is only close, the player is asked once to say it another way.
2. The server also makes the host's other moves on a timer
   (`src/lib/autopilot.ts`): strikes when time runs out, leftover answers, the
   next round, the awards and the Fast Round.

The host's screen can pause the game, take back a wrong call or take over.

## 3. How it works: the screens

```
            ┌────────────────────────┐
            │   TV / laptop screen   │   "Board": big answers grid,
            │   (game board)         │   scores, strikes, room code
            └───────────▲────────────┘
                        │
 ┌──────────────┐   ┌───┴──────────────┐   ┌─────────────────┐
 │ Host phone / │◄─►│   Game server    │◄─►│ Player phones   │
 │ laptop       │   │ (holds the game  │   │ join w/ code,   │
 │ (controls)   │   │  state, one room │   │ buzz, answer    │
 └──────────────┘   │  per game)       │   └─────────────────┘
                    └──────────────────┘
```

| Screen | Who uses it | What it does |
|---|---|---|
| **Board** | Shown on the TV | Answer grid, team scores, strikes, bank, room code + QR code to join |
| **Host** | The game host | Starts rounds, sees all answers, reveals answers, gives strikes, fixes mistakes |
| **Player** | Everyone else, on phones | Join with code + name, pick team, buzz in, type answers |

**Rooms.** When the host creates a game, the server makes a room with a short
code like `GQZK`. Phones join that room. Everything that happens in a room is
sent to all the screens in that room instantly.

**Real time.** Normal web pages only get new data when they ask for it. A game
needs the server to **push** updates the moment someone buzzes. For that we use
**WebSockets**, a connection that stays open so the server and phones can send
messages to each other at any time.

**One source of truth.** Only the server decides what happened (who buzzed
first, the score). Phones and the board just display what the server says.
This stops two phones from disagreeing, and it stops cheating.

## 4. Technology

| Part | Proposal | Why |
|---|---|---|
| Language | **TypeScript** | JavaScript with types, so many mistakes are caught before running. Same language on server and phones. |
| Web app | **Next.js** (React) | Very popular, lots of learning material, one project for all three screens. |
| Real time | **Socket.IO** (WebSockets) | Handles rooms, reconnects and flaky phone Wi-Fi for us. |
| Game logic | Plain TypeScript module with **unit tests** (Vitest) | The rules are the heart of the game; keeping them separate makes them easy to test. |
| Questions | JSON files in the repo to start | Easy to edit and review in PRs. A database can come later. |
| Hosting | **Render** (free web service) | They can run a long-lived server, which WebSockets need. (Vercel, the usual Next.js host, doesn't keep WebSocket connections open on its own.) |
| Checks (CI) | **GitHub Actions** | Runs lint, type checks and tests on every PR, for free. |

## 5. Milestones

Each milestone becomes a **GitHub milestone** holding its issues.

| # | Milestone | What we build | You learn | Target |
|---|---|---|---|---|
| 1 | **Foundations** | This plan, README, branch protection on `main`, labels, issue templates, first issues | Git basics, branches, PRs, reviewing, issues | Dec 14 |
| 2 | **Skeleton app + CI** | Next.js app that runs locally, linting, tests, GitHub Actions on every PR | Project setup, running locally, automated checks | Dec 16 |
| 3 | **Ship "hello world"** | Deploy the skeleton to a real URL; auto-deploy when `main` changes | Hosting, environments, continuous deployment | Dec 17 |
| 4 | **Rooms & joining** | Create room, join by code on phone, team lobby, board shows who joined | WebSockets, real-time state | Dec 19 |
| 5 | **Core gameplay (MVP)** | Face-off + buzzers, host controls, strikes, steal, bank, scoring, multipliers, ~30 original questions | Game logic, testing, UI | Dec 22 |
| 6 | **Family playtest** 🎄 | Fix what breaks, polish the board for a TV | Release, bug reports, hotfixes | Dec 23 to 25 |
| 7 | **Later** | Fast Round, sound effects, animations, question editor, family-written questions, answer auto-matching | Iterating on real feedback | 2027 |

The dates before Christmas are tight. If we slip, we cut scope (for example,
skip the steal animation) rather than skip the review/testing steps. Shipping a
smaller game that works beats a bigger one that breaks at the party.

## 6. How we work: Git and GitHub workflow

### Words you'll see a lot
- **Repository (repo):** the project folder plus its full history, stored on GitHub.
- **Commit:** a saved snapshot of changes with a message saying what and why.
  Small, focused commits make history easy to read and undo.
- **Branch:** a separate line of work. `main` is the official version. New
  work happens on a branch so `main` always stays working.
- **Pull request (PR):** a request to merge a branch into `main`. It shows the
  exact changes (the "diff"), lets people comment, and runs automatic checks.
- **Issue:** a to-do item (a feature, bug or question) tracked on GitHub.
- **CI (Continuous Integration):** automatic checks that run on every PR.
- **CD (Continuous Deployment):** automatically putting `main` live after a merge.

### The loop for every change
1. **Issue first.** Describe the change, e.g. "#7 Players can join a room by code".
2. **Branch.** Name it after the work: `feature/join-room`, `fix/buzzer-tie`,
   `docs/plan`.
3. **Commit** in small steps with clear messages, e.g.
   `Add room code generator`.
4. **Open a PR** that links the issue (`Closes #7`), so merging closes it.
5. **CI runs.** The PR can't merge while checks fail.
6. **Review.** Read the diff, leave comments, request changes or approve.
7. **Merge** using **"Squash and merge"**, which turns the PR into one tidy
   commit on `main`. Then delete the branch.
8. **Deploy.** Once CD is set up, the merge goes live automatically.

### Rules for `main` (set up in Milestone 1)
- No pushing directly to `main`; everything goes through a PR.
- Checks must pass before merging (once CI exists).
- Keep `main` always working and deployable.

### Who does what
- **Claude** writes code on branches, opens PRs and explains each change.
- **Shawn** owns the product decisions, reviews every PR, and merges it.
  Shawn will also do some hands-on steps himself (repo settings, his own
  branches and commits) to learn them for real.

## 7. Open decisions

| Decision | Options | Status |
|---|---|---|
| Game name | **Holiday Face-Off** | **Decided** (Dec 13) |
| Hosting | **Render**: deploys straight from GitHub, keeps WebSockets open, free | **Decided** (Dec 13) |
| Stack | TypeScript + Next.js + Socket.IO as above | **Decided** (Dec 13) |
| Win target | 300 points | Default, change any time |

## 8. Risks

- **Time:** 12 days to Christmas. Mitigation: small milestones, cut scope not quality.
- **Wi-Fi at the party:** phones may drop. Mitigation: Socket.IO auto-reconnect,
  players rejoin with the same name.
- **Typing answers is slow and messy.** Mitigation: host judges answers in the MVP.
- **Free hosting may sleep when idle.** Mitigation: open the game a minute
  before playing, or pick a plan that stays awake.
