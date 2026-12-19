# TECH DEFENDERS ONE — Known Issues

1. **Legacy Smoke Tests:** `smoke-test.js` contains legacy assertions for signup OTP and forgot-password flows, which were intentionally removed in Phase 2. Those specific legacy test cases should be updated or removed from `smoke-test.js`.
2. **Optional Collections in `db/demo-seed.js`:** Collections not registered in `db/store.js` (e.g., `contacts`, `payments`, `projects`, `tasks`, `employees`, `tickets`, `campaigns`, `documents`) are safely skipped by `safeInsert()` in `db/demo-seed.js`.
3. **Live Subshell Port Check:** Automated subshell spawn on `PORT=4179` timed out; run `START-TECH-DEFENDERS-ONE.bat` or `npm start` directly on `http://localhost:4173` to verify in your browser.
