# Contributing

## Getting started

```bash
npm install
npm test          # run the test suite
npm run typecheck # TypeScript build + type-check tests
npm run lint      # ESLint
npm run format    # Prettier (write)
```

Requires Node.js 20 or newer.

## Workflow

1. Create a branch from `main` named after the change, e.g. `feat/poker-engine`.
2. Make small, focused commits.
3. Open a pull request. CI must pass before merging.

## Commit messages

This project follows [Conventional Commits](https://www.conventionalcommits.org/):

```
<type>(<optional scope>): <short summary in the imperative>

<body: what changed and WHY>
```

Common types: `feat`, `fix`, `test`, `docs`, `refactor`, `perf`, `build`, `ci`, `chore`.

Example: `feat(poker): add side-pot calculation for all-in players`
