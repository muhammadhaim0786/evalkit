# 🧪 EvalKit — LLM Prompt Evaluation Playground

**Test your prompts like you test your code.** EvalKit is a free, open-source,
browser-only playground for running LLM prompts against a test set with
automatic graders, pass rates, and regression detection between runs.

No signup. No server. No build step. Your API key never leaves your browser.

![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)
![Runs in the browser](https://img.shields.io/badge/runs-100%25%20in%20browser-blue)
![No build step](https://img.shields.io/badge/build-none-orange)

## Why EvalKit?

Most prompt playgrounds are chat boxes: you type, you eyeball the answer, you
ship on a feeling. The moment a model update or a one-line prompt edit breaks
a case you were not looking at, you find out from your users.

Teams that take this seriously use heavy platforms (Langfuse, Braintrust,
Promptfoo) with servers, accounts, and setup. EvalKit is the lightweight
alternative for the other 90% of the work:

- **A test set, not a vibe.** Define cases once, run them on every change.
- **Automatic graders.** Contains, not-contains, exact match, regex,
  starts-with, and valid-JSON checks grade every output for you.
- **Regression detection.** Every run is compared with the previous one.
  Cases that passed before and fail now are flagged in red.
- **Zero setup demo mode.** A built-in simulated model with realistic
  failure modes (it over-promises discounts and forgets product names, the
  classics) lets you try the full loop in ten seconds.
- **Bring your own model.** Point it at any OpenAI-compatible endpoint
  (OpenAI, or a local server) and grade real outputs. Calls go straight
  from your browser to the endpoint; there is no EvalKit backend.

## Quick start

Option 1, just open it:

```bash
git clone https://github.com/muhammadhaim0786/evalkit.git
cd evalkit
open index.html        # or double-click the file
```

Option 2, serve it (needed by some browsers for file imports):

```bash
npx serve .            # or: python3 -m http.server 8000
```

Then:

1. Edit the **prompt template**. Use `{{variables}}` for per-case inputs.
2. Review the **test set**. Each case fills the variables and carries one or
   more graders. Grader values can use `{{variables}}` too.
3. Pick **Demo model** or **Your API**.
4. Press **Run evals** (or `Ctrl+Enter`). Read the pass rate, fix the prompt,
   run again, and watch regressions get caught.

## The sample project

EvalKit ships with a worked example: an SMS recovery agent for abandoned
Shopify carts. Its system prompt caps discounts at 15% and requires the
product name in every message. The demo model breaks both rules on some
cases, so your first run lands around 60%, and the failing graders show you
exactly why. Fix the prompt (or the model behaviour) and iterate. That loop
is the entire discipline of LLM evals in miniature.

## Test set format

Export and import use plain JSON, so test sets can live in your repo next to
your prompts:

```json
{
  "cases": [
    {
      "name": "Price objection",
      "vars": { "name": "Ayesha", "product": "Wireless Earbuds", "objection": "It is too expensive" },
      "graders": [
        { "type": "contains", "value": "{{product}}" },
        { "type": "not_contains", "value": "20%" }
      ]
    }
  ]
}
```

## Graders

| Grader        | Passes when the output…              |
|---------------|--------------------------------------|
| contains      | includes the text (case-insensitive) |
| not contains  | does not include the text            |
| exact match   | equals the expected text             |
| regex match   | matches the regular expression       |
| starts with   | opens with the expected text         |
| valid JSON    | parses as JSON                       |

A case passes only when **every** grader passes.

## Privacy

EvalKit runs entirely in your browser. Test sets, run history, and settings
are stored in `localStorage` on your machine. API keys are kept in memory
only and are sent only to the endpoint you configure. There is no analytics,
no tracking, and no EvalKit server to send anything to.

## Roadmap

- LLM-as-judge grader (bring your own judge model)
- Side-by-side diff between two runs
- CSV import for test sets
- Cost estimation per run for API mode
- Shareable read-only report links (encoded in the URL, still serverless)

Ideas and pull requests are welcome.

## Contributing

Found a bug or want a grader type? Open an issue or send a PR. Keep it
dependency-free: EvalKit's promise is that `index.html` plus two files is
the whole install.

## License

MIT © Muhammad Haim
