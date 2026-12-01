# Tests

All of these run against the Firebase emulators:

```bash
firebase emulators:start --only auth,firestore --project vexo-3d60f
```

- `node push/test.mjs` — the push sender.
- `node tests/rules/*.cjs` — security rules, one file per area.
- Browser tests (Playwright): start the app with `VITE_USE_EMULATORS=1 npx vite --port 5174 --host 127.0.0.1`,
  then `node tests/e2e/<name>.cjs [screenshot folder]` for `calls`, `rich`, `community`, `feel`, `effects`, `v2` or `mod`
  (disappearing messages, focus modes, send later, space home, Profile 2.0, moments, Today, watch together;
  `mod`: commands, locks, slowmode, timeouts, room and category permissions, the moderation log).

After editing `firestore.rules`, reload them into a running emulator:
`curl -X PUT -H 'Content-Type: application/json' --data '{"rules":{"files":[{"name":"firestore.rules","content":<the file as a JSON string>}]}}' http://127.0.0.1:8080/emulator/v1/projects/vexo-3d60f:securityRules`
(or restart the emulators).
