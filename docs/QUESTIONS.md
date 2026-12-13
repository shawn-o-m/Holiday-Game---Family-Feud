# Writing survey questions

All questions live in [`src/data/questions.json`](../src/data/questions.json).
Each one looks like this:

```json
{
  "id": "q033",
  "prompt": "Name something you bring to a potluck",
  "answers": [
    { "text": "Casserole", "points": 34 },
    { "text": "Salad", "points": 22 },
    { "text": "Dessert", "points": 18 },
    { "text": "Chips and dip", "points": 11 },
    { "text": "Drinks", "points": 7 }
  ]
}
```

## The rules (CI checks these automatically)

- **id**: unique, lowercase letters, numbers or dashes. Just use the next number, like `q033`.
- **prompt**: start with "Name…" so it reads like a survey question. No two prompts the same.
- **answers**: 3 to 8 of them, **most points first**, no duplicates.
- **points**: whole numbers, 1 or more, adding up to **100 or less** (we "surveyed 100 people";
  the rest gave odd answers that didn't make the board).

## Tips for good questions

- Aim for 5 to 7 answers. Fewer is too easy, and 8 is hard to finish.
- The top answer should be guessable, and the bottom one should make people say "oh, of course!"
- Inside jokes are great for your own family, but keep the default bank general.
- Watch the commas: every answer except the last needs a comma after its `}`.

## Checking your work

Run `npm test` before opening your PR. If anything is wrong, the test output
says which question and what to fix. The same test runs in CI on your PR.
