# Tests

All of these run against the Firebase emulators:

```bash
firebase emulators:start --only auth,firestore --project vexo-3d60f
```

- `node push/test.mjs` — the push sender.
- `node tests/rules/*.cjs` — security rules, one file per area.
- Browser tests (Playwright): start the app with `VITE_USE_EMULATORS=1 npx vite --port 5174 --host 127.0.0.1`,
  then `node tests/e2e/<name>.cjs [screenshot folder]` for `calls`, `rich`, `community` or `feel`.
