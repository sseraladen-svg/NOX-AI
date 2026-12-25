# NOX-AI plan

Written 25 December 2026, against commit `d54254d`. Paths are relative to the repo root.

## The idea

**Try the cheapest model that can do the job, check the result, and move up only if it fails.**

A local Ollama model goes first. Free checks and the project's own tests judge the result. A cloud model takes over only when they fail. Every run shows what it cost and what it saved.

Model cascades are not new. NOX-AI's angle is doing it with your own machine, your own keys, a visible plan and a visible bill.

## Phase 0: harden and stabilise

Nothing else ships before this.

- Complete a security hardening pass. Details are tracked privately.
- Fix the failing agent test.
- Bring the README in line with the code, fix broken screenshot links and add `LICENSE`.

**Done when:** CI passes and each fix has a test where one applies.

## Phase 1: escalation

| Task | Where |
|---|---|
| Ladder of models per role: local, then cheap cloud, then strong cloud | `src/lib/multi-model-types.ts`, `agent-routing.ts` |
| Judge each attempt: validators, editor diagnostics, then project tests | `validators.ts`, `agent-runner.ts`, `run-js.ts` |
| Escalate on failed checks, provider error or quota | `agent-runner.ts`, `agent-model.ts` |
| Spending limit per run, shown before it starts | `agent-panel.tsx`, `agent-store.ts` |
| Current prices; unknown models show "unknown", not a guess | `multi-model-types.ts`, `usage-logger.ts` |

**Done when:** a run shows which rung answered, why it moved up, and its cost.

**Main risk:** today's checks catch broken syntax and missing references, not wrong behaviour. Running tests is required, not optional.

## Phase 2: prove it

- Pick 20 to 30 small coding tasks, each with a test that says pass or fail.
- Run them all local, all cloud and mixed.
- Record pass rate, cost and time. Publish the script and the results.

**Decision:** if mixed passes nearly as often as all cloud at clearly lower cost, continue. If not, stop adding features and keep NOX-AI as a portfolio project.

## Phase 3: new interface

One screen replaces the three-mode picker.

| Area | Contents |
|---|---|
| Left rail | Start, Code, Compare, Savings. Start replaces a separate Chat screen; model setup lives there |
| Centre | The work: conversation, editor or comparison |
| Run ladder (right) | Each rung tried, its check result, cost, and the running total |
| Composer | One input with mic, attachments, spending limit |

Build order: new shell and theme, then the Start screen, run ladder, Code, Compare and Savings.
Use plain words on screen (free, cheaper online, best online) and label savings as estimates. Old routes keep working until their replacement is ready.

## Phase 4: transform what exists

| Today | Becomes |
|---|---|
| Single mode | Auto chat with manual override |
| Deep Analysis | Compare: one prompt on 2 or 3 models |
| Coding tab | Part of the Code workspace |
| Vision | Screenshot to UI, saved into the workspace |
| Voice | Microphone in the composer |
| Robotics | Example plugin with its own checks |
| Usage dashboard | Savings: money saved and success by task type |

## Phase 5: open it up

Plugins, MCP support, real git, search over your own files, run reports you can share.

## Not doing yet

Teams, billing, mobile apps, more providers.

## Open questions

- Do other people have accounts or saved keys on the live app? This decides how urgent Phase 0 is.
- Which local model can your machine run? This sets the first rung.
