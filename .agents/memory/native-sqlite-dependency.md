---
name: Native SQLite dependency
description: Workspace package-install behavior for native better-sqlite3 builds.
---

Native Node packages such as `better-sqlite3` must be explicitly included in the workspace's allowed build dependencies before their install script can compile successfully.

**Why:** The workspace package manager blocks dependency build scripts by default, so the package can appear installed while its native binding is unusable.

**How to apply:** When adding or updating a native Node dependency, allow only that package in `onlyBuiltDependencies`, then verify the runtime can load it with a small in-memory database check.