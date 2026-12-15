# Rule Detective

Deduce hidden card attribute rules using visual examples, hypothesis card tests, and structured rule formulas.

![Gameplay in a desktop WebOS window](docs/desktop.png)

[Phone view](docs/phone.png) · [Game rules](docs/CORE-RULES.md)

Open **Games → Learning & Strategy → Rule Detective**. The screenshots above show the previous interface with synthetic gameplay.

## Solve a case

Look for attributes shared by both FITS cards. On Standard, choose two different attributes and their values. A card must match both conditions. Use **Check rule** to submit one of three guesses. Beginner uses one condition. Expert also allows “is not”.

**Hint** shows one condition at a time. Expand **Test a sample card** and change any of the five attributes to try your own example. Testing costs one of five tests and leaves your guesses intact. **Reveal Rule** ends the case for partial credit.

## Save and recover

Opening a saved case restores its difficulty, clues, submitted guesses and tests. **New Case**, **Investigate Next Case** and difficulty changes ask before discarding unsaved progress. A fresh case asks for a new file on Save. Unsubmitted control selections are temporary.

## Verification

Use the WebOS learning-game-core revision with the `newDocument` workspace helper. The Node tests use an in-memory host and deterministic rounds. Hardware GPU, software rendering, touchscreen and signed-in recovery on this revision still need browser checks.

Run the native suite in the WebOS npm workspace with `node --test tests/*.test.mjs` from this directory.

Use **Game files → Save** to keep a round as `.rule-detective.json`. Open that file from WebOS Files to continue playing. Anon files last for this browser tab. Register before leaving to keep them in your account.
