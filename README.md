# Holiday Face-Off

A party game for family holidays, inspired by classic TV survey games: two
families face off to guess the most popular answers to survey questions.

- A **TV or laptop** shows the big game board.
- A **host** runs the game from their own screen (reveal answers, give strikes).
- **Players join from their phones** with a short room code, then buzz in and
  answer from their phone.

> The name, questions, artwork and branding are all our own. We borrow the
> well-known gameplay ideas, not the TV show's name or look.

## Status

🎄 **Ready for game night.** Full game (face-off, play or pass, strikes,
steals, double and triple rounds, sudden death), the Fast Round bonus game,
TV show music and sounds, family intros, phone buzzers and cheers, optional
player selfies in costume on the TV (deleted when the game ends), a host
in costume who introduces the teams, a walk-on with
a nickname and tune for every player, a microphone that
puts the host's voice on the TV, and awards
for the best answer, biggest steal and funniest miss. Read the
full plan in [`docs/PLAN.md`](docs/PLAN.md), and before a party run through
[`docs/PLAYTEST.md`](docs/PLAYTEST.md).

## Play it

The live app runs on [Render](https://render.com)'s free plan. The free plan
sleeps after 15 minutes without visitors, so the first visit can take about a
minute to wake it up. Open it 5 minutes before game night, and don't merge
pull requests while people are playing: every deploy restarts the server and
ends games in progress.

## Run it on your computer

You need [Node.js](https://nodejs.org/) version 22 (the "LTS" download) and
[Git](https://git-scm.com/).

```bash
git clone https://github.com/shawn-o-m/Holiday-Game---Family-Feud.git
cd Holiday-Game---Family-Feud
npm install        # download the libraries the app uses
npm run dev        # start the app in development mode
```

Then open <http://localhost:3000>. You should see "Connected to game server"
with a green dot.

### Useful commands

| Command | What it does |
|---|---|
| `npm run dev` | Runs the app locally; pages reload as you edit |
| `npm test` | Runs the unit tests once |
| `npm run lint` | Checks the code for common mistakes and style issues |
| `npm run typecheck` | Checks TypeScript types without running anything |
| `npm run build` | Builds the optimized production version |
| `npm start` | Runs the production build (after `npm run build`) |

### Where things live

| Path | What's there |
|---|---|
| `server.ts` | The game server: serves the pages and runs Socket.IO |
| `src/app/` | The pages (Next.js "App Router") |
| `src/server/` | Socket.IO event handlers (the server side of each screen's messages) |
| `src/components/` | Reusable pieces of UI |
| `src/lib/` | Game logic in plain TypeScript, with tests next to it |
| `.github/workflows/ci.yml` | The automatic checks that run on every PR |
| `.github/workflows/code-review.yml` | The automatic code review on every PR ([how it works](docs/CODE_REVIEW.md)) |
| `render.yaml` | How Render builds and runs the live app |
| `src/data/questions.json` | The survey questions ([how to write them](docs/QUESTIONS.md)) |
| `docs/PLAN.md` | The project plan |

## How we work on this repo

Every change goes through the same loop, even small ones:

1. Open (or pick) an **issue** that describes the change.
2. Create a **branch** off `main` for that change.
3. Make **commits** on the branch.
4. Open a **pull request** (PR) so the change can be reviewed.
5. Automatic **checks** (CI) run on the PR: lint, type check, tests, build.
   An automatic **code review** also posts any bugs, security or privacy
   problems it finds as a comment.
6. Shawn **reads the review**, then reviews and merges the PR into `main`.
7. Once CI passes on `main`, **Render deploys it** automatically.

The details, and the reasons behind each step, are in
[`docs/PLAN.md`](docs/PLAN.md#6-how-we-work-git-and-github-workflow).
