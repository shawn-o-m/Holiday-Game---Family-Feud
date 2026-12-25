# Writing survey questions

All questions live in [`src/data/questions.json`](../src/data/questions.json).
Each one looks like this:

```json
{
  "id": "q125",
  "prompt": "Name something you might bring to a potluck",
  "answers": [
    { "text": "Casserole", "points": 34 },
    { "text": "Salad", "points": 22 },
    { "text": "Dessert", "points": 18 },
    { "text": "Chips and dip", "points": 11 },
    { "text": "Drinks", "points": 7 },
    { "text": "Bread", "points": 5 }
  ]
}
```

## The rules (CI checks these automatically)

- **id**: unique, lowercase letters, numbers or dashes. Use the next number after the last question in the
  file. Some numbers are missing because weak questions were removed, and that's fine.
- **prompt**: no two the same. Most start with "Name…", but "Tell me…" and "Fill in the blank…" work too.
- **answers**: **5 to 8** of them, **most points first**, no duplicates.
- **points**: whole numbers, 1 or more, adding up to **85 to 100** (it's "out of 100 people"; the rest
  gave odd answers that didn't make the board).
- **top answer**: **60 points or less**. Above that, everyone says it and the face-off is over.

For words that aren't listed, the game falls back on a dictionary of similar
words (`src/data/similar-words.json`, from [WordNet](https://wordnet.princeton.edu/),
free to use with credit). `scripts/build-similar-words.ts` says how to rebuild it.
Those are less certain, so the host gets the final say. Family questions written in the app are held to looser rules: 3 to 8 answers, any total up to 100.

## Where the points come from

**Most points are estimates.** We wrote the questions and guessed how 100 people would answer. Nobody
was surveyed.

**The questions marked `"source": "protoqa"` use real survey results.** They come from the part of
[ProtoQA](https://github.com/iesl/protoqa-data) (Boratko et al., 2020,
[paper](https://arxiv.org/abs/2005.00771)) where researchers wrote new questions and asked about 100
people in the US online. It's shared under
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), which lets us reuse it if we give credit and
say what we changed: we shortened some wording, grouped similar answers and left out rare or unclear
ones. Real surveys have more one-off answers, so these may total as little as 70.

**Don't copy questions from the TV show, fan sites or board games.** Their questions and answers belong
to someone else, and this repo is public. The rest of ProtoQA was collected from TV show fan sites, so
only use its `dev.crowdsourced.jsonl` file.

## Other wordings for phone answers

When a player answers on their phone, the game has to know that "mobile" means "Phone".
[`src/data/accepted-answers.json`](../src/data/accepted-answers.json) lists the
other wordings that count, by question id and answer:

```json
"q125": {"Casserole":["hot dish","lasagna"],"Drinks":["pop","wine"]}
```

Plurals, word endings and small words like "a" or "my" are handled already, so
only add different words. If you change an answer's text in the question bank,
change it here too (a test checks). Family questions written in the app have no
such list, so for those players need to say the words on the card.

## Tips for good questions

- Ask about people, not facts. "Name an excuse for not answering a phone call" gets a table talking.
  "Name one of Santa's reindeer" is a quiz.
- Anyone from 8 to 80 should have an answer within three seconds.
- Each answer should be its own idea. If "Use a phone" and "Text" are both there, the host has to argue.
- Leave room for one funny answer that people will really say.
- Aim for 5 to 7 answers. 8 is hard to finish.
- The top answer should be guessable, and the bottom one should make people say "oh, of course!"
- Inside jokes are great for your own family, but keep the default bank general.
- Watch the commas: every answer except the last needs a comma after its `}`.

## Checking your work

Run `npm test` before opening your PR. If anything is wrong, the test output
says which question and what to fix. The same test runs in CI on your PR.

## Family questions from the app

You can also write questions in the app at **/questions** (linked from the home
page). They're saved on that device only, and the host picks them in the lobby:
"Play them first" or "Only family questions".

To make favourites part of the game for **everyone**, add them to the repo:

1. On the /questions page, tap **Export to a file**. You get
   `holiday-face-off-family-questions.json`, in the same shape as
   `src/data/questions.json`.
2. Make a branch, e.g. `git switch -c questions/family-favourites`.
3. Copy the questions you want from the exported file into the `questions` list
   in `src/data/questions.json`, and change each id from `fam-001`, `fam-002`, …
   to the next bank numbers (one more than the last id in the file, and so on).
4. Run `npm test`. It checks the rules above, and that no id or prompt is repeated. The bank is stricter
   than the app, so you may need to add an answer or adjust the points.
5. Commit, push, open a PR, and watch CI check your questions.
