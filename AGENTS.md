# Repository Guidelines

## Project Structure & Module Organization
This repository is currently documentation-first. The core artifact is `Prd/VoiceAgent_MVP_PRD.md`, which defines MVP scope, requirements, architecture, and milestones.

- Store product and planning documents in `Prd/`.
- Use descriptive filenames (example: `VoiceAgent_<Topic>.md`).
- Keep requirements traceable by preserving IDs like `FR-1`, `FR-2`, etc.
- If implementation code is added, include a clear top-level structure in the same PR (for example, `src/` + `tests/`) and reference the relevant PRD sections.

## Build, Test, and Development Commands
No application build pipeline is configured yet. Use lightweight documentation checks:

- `rg --files` to list repository files quickly.
- `sed -n '1,160p' Prd/VoiceAgent_MVP_PRD.md` to inspect key sections.
- `npx markdownlint-cli2 "**/*.md"` to lint Markdown before opening a PR.

## Coding Style & Naming Conventions
For this repository, consistency in documentation is the primary style requirement.

- Use Markdown headings (`#`, `##`, `###`) with clear, short titles.
- Prefer concise bullets and direct language over long narrative blocks.
- Keep requirement text actionable and measurable (include acceptance criteria).
- Follow existing naming patterns and keep new files purpose-specific.

## Testing Guidelines
Testing currently means document validation and requirement integrity.

- Verify that updated sections do not conflict with goal/non-goal boundaries.
- When changing functional requirements, update acceptance criteria in the same edit.
- Run Markdown linting and manually review heading hierarchy and link correctness.

## Commit & Pull Request Guidelines
Git history is not available in this snapshot, so no established commit convention can be inferred. Use Conventional Commits going forward:

- Example: `docs: clarify FR-3 instruction editing behavior`

PRs should include:

- A short summary of what changed and why.
- Exact files/sections modified (example: `Prd/VoiceAgent_MVP_PRD.md`).
- Any follow-up tasks or open questions.

## Security & Configuration Tips
- Do not commit secrets, credentials, or production phone numbers.
- Use placeholders in documentation (example: `<OPENAI_API_KEY>`, `<EXOTEL_API_KEY>`).
- Mask personally identifiable data in examples and call-log samples.
