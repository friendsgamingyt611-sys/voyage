# AGENTS.md

## Communication & Editing Rules

- **Explain before editing when asked a question**: When the user asks to explain, analyze, investigate, or plan something (e.g. "why...", "explain...", "plan on..."), **do not modify source files on your own**. Report findings and proposed fixes first, then wait for explicit approval before making code changes.
- **Scope discipline**: Only implement settings, features, and refactors that were explicitly planned and approved. Do not add unrelated settings or speculative changes.
- **Minimal diff by default**: Only make the smallest changes directly required to solve the user's request. If you have extra ideas or improvements, suggest them and ask first instead of adding them on your own.

## UI Conventions

- **Default header icon button size**: Use `var(--icon-btn-size)` (`34px`) for standalone header icon buttons (e.g. sidebar toggle, Settings) to stay consistent when adding new buttons.
