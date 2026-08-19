---
name: Native SQLite dependency
description: Workspace package-install behavior for native better-sqlite3 builds.
---

Native Node packages such as `better-sqlite3` must be explicitly included in the workspace's allowed build dependencies before their install script can compile successfully.

**Why:** The workspace package manager blocks dependency build scripts by default, so the package can appear installed while its native binding is unusable.

**How to apply:** When adding or updating a native Node dependency, allow only that package in `onlyBuiltDependencies`, then verify the runtime can load it with a small in-memory database check.

Native SQLite binaries must be built and executed with the same Node.js major version; a Node 24 binary loaded by Node 20 can fail with an undefined V8 symbol instead of a clear ABI error.

**Why:** The imported project had a Node 24 SQLite build while its Replit module selected Node 20, so the bot failed before connecting to Discord.

**How to apply:** Keep the `.replit` Node module aligned with the runtime used to install native dependencies, then validate with `node -e "require('better-sqlite3')(':memory:')"` before starting the workflow.