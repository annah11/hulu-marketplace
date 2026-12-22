-- Creates the isolated databases used by the test suites (runs once, on first container start).
-- mnalesh_test: API integration tests (truncated between tests).
-- mnalesh_e2e:  Playwright end-to-end suite (reset and re-seeded before each run).
CREATE DATABASE mnalesh_test OWNER mnalesh;
CREATE DATABASE mnalesh_e2e OWNER mnalesh;
