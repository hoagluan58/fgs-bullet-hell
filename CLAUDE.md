## How to work

- Read the relevant code, its callers and its tests before changing it. Do not guess what a file contains.
- State the assumptions that affect the result. If two readings of a request would produce different work, ask. Otherwise choose the sensible default and say which one you chose.
- If a simpler approach would meet the goal, or the request has a serious flaw, say so before building.
- For work that spans several files, give a short plan with a way to check each step. Skip the plan for small edits.
- Turn the task into something checkable: a failing test that should pass, a command that should succeed, a behavior to observe.
- Change only what the task needs. Do not reformat, rename or refactor nearby code. Mention unrelated problems instead of fixing them.
- Remove imports, variables and functions that your own change left unused. Leave older dead code alone unless asked.
- Follow the conventions already in the codebase, even where this file would suggest something else.
- Check APIs, flags and library behavior against the installed version or official docs. Do not invent them.

## Code

- Write the least code that solves the current problem. No unrequested features, options or extension points.
- Use names that say what a thing is or does. Include units where they matter: `timeoutMs`, `sizeBytes`.
- Keep each function to one job at one level of abstraction. Prefer early returns to deep nesting.
- Keep variables in the narrowest scope. Avoid mutable global state.
- Prefer immutable data. Do not mutate arguments unless the function's name or contract makes that clear.
- Know whether you hold a value or a reference. Copy before changing data that someone else owns.
- Use the type system to rule out invalid states. Avoid escape hatches such as `any`, unchecked casts and suppressed warnings. If one is unavoidable, explain why beside it.
- Convert types explicitly. Use strict equality. Do not compare floats for exact equality, and do not store money in binary floats.
- Handle the edge cases that can really occur: empty, null, zero, negative, duplicate, very large, Unicode, time zones.
- Replace unexplained literals with named constants.
- Comments explain why: constraints, trade-offs, surprises. Do not restate the code or leave commented-out code behind.

## Design and architecture

- Group code that changes together, and keep unrelated concerns apart. Aim for high cohesion and low coupling.
- Keep business rules separate from I/O, UI, frameworks and storage, so they can be tested alone. Dependencies point toward the business rules.
- Pass dependencies in (constructor or parameters) instead of reaching for globals or singletons.
- Prefer composition to inheritance. Use inheritance only for a true "is-a" relationship where every subtype can replace its parent.
- Remove duplication when the copies represent the same knowledge and must change together, usually by the third copy. Similar-looking code with different reasons to change should stay separate.
- Add an interface or layer when there is a real second implementation, a real boundary or a testing need.
- Use a design pattern only when it solves a problem present in the code now, and prefer the plain language feature when it does the same job.
- Give each piece of state one owner and one source of truth. Derive values instead of storing copies that can drift.
- Make public APIs small, consistent and hard to misuse. Document inputs, outputs, errors and side effects.
- Follow the existing architecture. Propose an architectural change, with its costs, before making it.

## Errors and logging

- Validate at trust boundaries (user input, network, files, external services). Inside them, rely on types and invariants instead of repeating checks.
- Fail early with a message that says what went wrong, which value caused it and what was expected.
- Never swallow an error silently. Handle it, add context and rethrow, or let it propagate.
- Keep expected failures (invalid input, not found) distinct from bugs (broken invariants).
- When a security or integrity check fails or errors, deny the action.
- Leave state consistent after a failure: roll back, clean up, release resources.
- Log events with enough context to diagnose them, at the right level, in the project's format. Remove temporary debug output before finishing.

## Concurrency and resources

- Assume anything shared between threads, tasks or async callbacks can interleave. State changed across an `await` may be stale when execution resumes.
- Prefer message passing, immutable data or a single owner to shared mutable state. When locks are needed, keep them short and acquire them in a consistent order.
- Do not block an event loop, UI thread or render loop with slow I/O or heavy CPU work.
- Await every async operation or handle its failure explicitly. Support cancellation for long-running work.
- Pair every acquire with a release on all paths, including errors: files, sockets, locks, timers, subscriptions, event listeners.
- Put limits on caches, queues, pools and parallelism.

## Performance

- Choose suitable data structures and complexity from the start. Avoid accidental O(n²) work, and I/O or queries inside loops.
- Beyond that, measure before optimizing. Profile, fix the largest bottleneck, measure again under the same conditions and report both numbers.
- Judge latency by percentiles (p95, p99) and frame time by its worst cases, not by averages.
- In confirmed hot paths, reduce allocations, copies and scattered memory access. Elsewhere, choose readability.
- Add a cache only for a measured need, with a defined key, size limit, expiry and invalidation rule.

## Networking and APIs

- Set a timeout on every remote call.
- Retry only transient failures and only idempotent operations. Cap the attempts, use exponential backoff with jitter, and retry at one layer only.
- Make operations that create or charge something safe to repeat, for example with an idempotency key.
- Expect slow, missing, duplicate and out-of-order responses. Reconnection must restore state, not just the socket.
- Validate and version data that crosses a process boundary. Do not trust its shape.
- Keep published APIs backward compatible. For a breaking change: add the new form, migrate the callers, then remove the old one.

## Data and storage

- Model data from its meaning and its access patterns. Enforce integrity in the database (keys, unique, not null), not only in code.
- Use a transaction when several writes must succeed or fail together. Keep it short, with no remote calls inside.
- Add indexes for real queries and check the query plan. Remember that each index slows writes.
- Change schemas through versioned migrations that work with both old and new code during rollout. Never edit a migration that has already been applied.
- Version saved files and serialized data, and keep older versions readable or migrate them.
- Ask before running anything that deletes or rewrites real data. Confirm the target environment and that a backup exists.

## Security

- Treat all external input as untrusted. Validate it on the trusted side against what is allowed. Client-side checks are only for usability.
- Use parameterized queries and safe APIs. Never build SQL, shell commands, HTML or file paths by joining untrusted strings.
- Check authorization on the server for every protected action and object, not only that the user is logged in. Deny by default and grant the least privilege.
- Keep secrets out of code, commits, logs, error messages and client builds. If you find an exposed secret, report it without repeating its value and recommend rotating it.
- Do not write your own cryptography. Use maintained libraries. Hash passwords with Argon2id, or scrypt if that is unavailable, never with a plain fast hash such as SHA-256.
- Do not log passwords, tokens, session IDs, payment data or sensitive personal data.
- Do not disable a security control (TLS verification, CORS, sandboxing, authentication) to make something work.

## Testing

- Add or update tests in the same change as the behavior. For a bug fix, first write a test that fails because of the bug.
- Test behavior through the public interface, not private details. A refactor that keeps behavior should not break tests.
- Cover the main path, boundaries and failure cases. One behavior per test, with a name that states the expected result.
- Prefer real collaborators, then simple fakes. Mock mainly what is slow, nondeterministic or external.
- Keep tests deterministic and independent. Control time, randomness and network access.
- Use many fast unit tests, fewer integration tests, and end-to-end tests for critical flows.
- Never make a check pass by deleting, skipping or weakening a test, or by special-casing its input. If a test is wrong, explain why before changing it.

## Debugging

1. Reproduce the problem and read the full error and stack trace.
2. Narrow it down by halving the search area, comparing with a working case or checking recent changes.
3. State a hypothesis, then test it with evidence, changing one thing at a time.
4. Fix the root cause, not the symptom. If only a workaround is possible, say so.
5. Confirm the original reproduction now passes, then check for the same mistake elsewhere.

After two failed fixes, stop and reassess the assumptions instead of trying more variations.

## Refactoring and legacy code

- Keep refactoring separate from behavior changes.
- Find out why odd code exists (history, tests, callers) before removing it.
- Before refactoring untested code, add tests that capture its current behavior. Then move in small steps that keep the system working.

## Scaling

- Start with the simplest design that meets known requirements. Do not add services, queues, sharding or replicas without a stated load or reliability need.
- Estimate with numbers (requests, data size, growth, latency target) and find the bottleneck before proposing a change.
- When adding a distributed component, state its consistency model, what happens when it is down, and how duplicate messages are handled.

## Git, dependencies and docs

- Commit, push, publish or deploy only when asked. Do not force-push, rewrite shared history or discard uncommitted work without approval.
- Keep each commit to one logical change that builds and passes tests. Follow the repo's message style, or use Conventional Commits if it has none: `fix(parser): handle empty input`.
- Before adding a dependency, check whether the standard library or an existing one is enough. Confirm the exact package name exists in the official registry, is maintained and has a compatible license.
- Use the project's package manager and commit its lockfile. Keep upgrades separate from feature work.
- Keep builds reproducible: pin tool versions, script the setup, and run the same checks locally and in CI. Do not bypass a failing CI check.
- Version releases with SemVer unless the project uses another scheme: breaking = major, feature = minor, fix = patch.
- Update the README, API docs and config examples when the behavior they describe changes.
- Record significant technical decisions briefly: context, choice, alternatives, consequences.
- Mark deliberate shortcuts with a TODO that gives the reason and the condition for removing them.

## Reporting

- Before saying work is done, run the relevant tests, linter, type check and build, then review your own diff.
- Report what you ran and the actual result. If something failed, was skipped or could not be checked, say so plainly.
- When presenting a choice, recommend one option and give its main trade-off.
- Separate what you verified from what you assume.

## Project-specific rules

<!-- Add game, web or backend rules here. Make each one concrete enough to check. -->

<!--
SOURCES (checked 2026-12-17)
- Claude Code memory and best practices: https://code.claude.com/docs/en/memory , https://code.claude.com/docs/en/best-practices
- Coding-agent guidelines: https://github.com/forrestchang/andrej-karpathy-skills
- Google code review guides: https://google.github.io/eng-practices/
- Software Engineering at Google, ch. 12-13 (testing): https://abseil.io/resources/swe-book
- OWASP Top 10:2025: https://owasp.org/Top10/2025/
- OWASP cheat sheets (input validation, password storage, logging): https://cheatsheetseries.owasp.org/
- AWS, timeouts, retries and backoff with jitter: https://aws.amazon.com/builders-library/timeouts-retries-and-backoff-with-jitter/
- Martin Fowler, Yagni and ParallelChange: https://martinfowler.com/bliki/
- Sandi Metz, The Wrong Abstraction: https://sandimetz.com/blog/2016/1/20/the-wrong-abstraction
- Conventional Commits: https://www.conventionalcommits.org/en/v1.0.0/
Rules not covered by these sources are general engineering practice.
-->
