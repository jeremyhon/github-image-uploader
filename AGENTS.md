# Repository Guidelines

## Project Structure & Module Organization
- `src/` contains the TypeScript CLI implementation (entry at `src/index.ts`).
- `index.ts` in the repo root is a minimal stub; the CLI is wired via `package.json` to `src/index.ts`.
- `README.md` documents usage and CLI flags.
- Generated local state lives in `.cache/` (not tracked), including `.cache/gh-attach-state.json` for login sessions.

## Build, Test, and Development Commands
- `bun install` installs dependencies.
- `bun run dev` runs the CLI in hot-reload mode and prints help output.
- `bun run login -- --pr https://github.com/ORG/REPO/pull/123` launches Playwright to log in and store session state.
- `bun run upload -- --pr https://github.com/ORG/REPO/pull/123 --file /path/to/image.png` uploads an image and prints markdown.
- `bun run check` runs Biome format + lint checks.
- `bun run format` auto-formats code.
- `bun run lint` runs Biome lint only.
- `bun run typecheck` runs TypeScript in `--noEmit` mode.

## Coding Style & Naming Conventions
- Formatting and linting are enforced by Biome (`biome.json`): tab indentation and double quotes.
- Prefer explicit, readable TypeScript; keep CLI flow in `src/index.ts` organized by subcommand.
- Use `camelCase` for variables/functions and `PascalCase` for types/interfaces/classes.

## Testing Guidelines
- No automated tests are currently configured. Validate changes by running `login` and `upload` flows against a test PR.
- If you add tests, place them in a `tests/` or `__tests__/` directory and add a script entry (e.g., `bun test`).

## Commit & Pull Request Guidelines
- There is no established commit history yet. Use clear, imperative subjects (e.g., "Add policy URL override").
- PRs should include a concise summary, expected behavior, and any manual verification steps.
- Include sample output or screenshots if CLI output formatting changes.

## Security & Configuration Notes
- The session state file contains authentication cookies. Do not commit `.cache/` or any state files.
- Use `--state-path` to store session state outside the repo if needed.
