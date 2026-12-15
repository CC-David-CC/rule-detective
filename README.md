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

Use the WebOS learning-game-core revision with the `newDocument` workspace helper. The Node tests use an in-memory host and deterministic rounds. See the browser results below.

Run the native suite in the WebOS npm workspace with `node --test tests/*.test.mjs` from this directory.

Use **Game files → Save** to keep a round as `.rule-detective.json`. Open that file from WebOS Files to continue playing. Anon files last for this browser tab. Register before leaving to keep them in your account.

## WebOS compatibility review · 15 December 2026

The sampled production build (`0a6c3dde`) only submitted one condition when the default puzzle required two. The preview (`c969f9cd`) accepts both conditions, displays the clues earned with **Hint** and restores saved trials and guesses. Changing difficulty or starting a new case protects the earlier file.

All 23 Node tests passed with learning-game-core `d7a77e4a`. They exercised the visible rule builder across difficulty levels and checked recovery with an in-memory file store.

The guest preview passed six automated Chromium runs on NVIDIA hardware and SwiftShader software rendering at 390, 820 and 1366 pixels wide. The tests solved a two-condition case and an Expert puzzle. The first task appeared in 0.83–1.12 seconds after launch on the test host. The two smaller layouts used touch emulation. A separate signed-in run saved progress on NVIDIA hardware. A fresh SwiftShader session recovered the same visible progress and downloaded identical file bytes through Files. Physical mobile devices, agent commands and this build on the public site still need separate checks.

The tested tasks worked with software rendering. The browser tests checked the graphics adapter independently with WebGL pixel readbacks. They do not establish a hardware GPU requirement.

**Agent and transfer behavior.** Use the visible controls in a shared session. The offline checks found that calling the model directly can change the save without updating the screen. No standalone agent command interface is certified.

Save a new round under a free filename before transferring it. In an in-memory Files test, saving and the workspace transfer callback produced identical bytes for the same progress. The test also confirmed that a stale revision or changed account blocks an update. A live transfer between devices remains unverified.
