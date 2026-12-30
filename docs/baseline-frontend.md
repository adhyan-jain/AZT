# Frontend baseline (before changes)

Recorded on `revamp/cms-pipeline` at 4219266, Node v25.8.0, npm 11.18.0, `NEXT_PUBLIC_API_URL=http://localhost:4000` with nothing listening on port 4000.

| Command | Result |
| --- | --- |
| `npm install` | exit 0; `npm audit` reports 19 vulnerabilities (1 low, 9 moderate, 7 high, 2 critical) |
| `npm run lint` | exit 1, 41 errors, 0 warnings |
| `npx tsc --noEmit` | exit 0 |
| `npm run build` | exit 0 (API down) |

`frontend/CLAUDE.md` only says `@AGENTS.md`; that file does not exist.

## Lint errors by file and rule

```
  2  src/app/about/page.tsx  react/no-unescaped-entities
  1  src/app/admin/articles/new/page.tsx  @typescript-eslint/no-explicit-any
  1  src/app/admin/articles/new/page.tsx  react-hooks/set-state-in-effect
  4  src/app/admin/articles/page.tsx  @typescript-eslint/no-explicit-any
  1  src/app/admin/articles/page.tsx  react-hooks/set-state-in-effect
  3  src/app/admin/directory/page.tsx  @typescript-eslint/no-explicit-any
  1  src/app/admin/directory/page.tsx  react-hooks/set-state-in-effect
  1  src/app/admin/editions/new/page.tsx  @typescript-eslint/no-explicit-any
  2  src/app/admin/editions/page.tsx  @typescript-eslint/no-explicit-any
  3  src/app/admin/users/page.tsx  @typescript-eslint/no-explicit-any
  1  src/app/admin/users/page.tsx  react-hooks/set-state-in-effect
  1  src/app/articles/ArticlesClient.tsx  react-hooks/set-state-in-effect
  3  src/app/login/page.tsx  @typescript-eslint/no-explicit-any
  1  src/app/login/page.tsx  react/no-unescaped-entities
  1  src/components/Footer.tsx  react/no-unescaped-entities
  3  src/components/TagPicker.tsx  @typescript-eslint/no-explicit-any
  9  src/lib/api.ts  @typescript-eslint/no-explicit-any
  1  src/lib/auth.tsx  react-hooks/set-state-in-effect
  2  src/lib/fuzzySearch.ts  @typescript-eslint/no-explicit-any
```
