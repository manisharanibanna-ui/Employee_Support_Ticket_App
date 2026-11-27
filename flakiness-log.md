# Playwright Flakiness Log

## Original five full-suite runs (before the fix)

| Run | Passed | Failed | Duration | Result / notes |
|---|---:|---:|---|---|
| 1 | 146 | 0 | 6.6 minutes | Passed |
| 2 | 146 | 0 | 6.9 minutes | Passed |
| 3 | 146 | 0 | Not recorded | Passed |
| 4 | 146 | 0 | Not recorded | Passed |
| 5 | 144 | 2 | 11.6 minutes | Firefox UI15 comment timeout and UI16 logout navigation timeout |

The original five runs did not all pass: Run 5 had two failures.

## Post-fix verification

| Verification | Passed | Failed | Result / notes |
|---|---:|---:|---|
| Targeted Firefox verification | UI15 and UI16 passed | 0 | Both previously failing tests passed |
| Full regression suite | 146 | 0 | Passed |
| Smoke test | 38 | 0 | Passed |

The UI15 test timeout was increased for its longer Firefox workflow, and the login page object now waits for the dashboard role marker before continuing. The targeted Firefox verification passed after these changes.
