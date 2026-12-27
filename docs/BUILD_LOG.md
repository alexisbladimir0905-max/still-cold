# Build log: how the AWS Amplify skill was used

Times are UTC. The work was done in Claude Code; its session record holds every command below.

| When | What |
|---|---|
| 2026-12-25 03:50 | Skill installed: `aws agent-toolkit add-skill --skill-name aws-amplify --skill-version v3 --agent claude-code`. AWS CLI 2.44.8 answered `Installed aws-amplify (v3) to Claude Code`. Its 99 files had been read and scanned first, and the installed copies matched. |
| 2026-12-25 04:07 | Skill loaded in the session that built this app. |
| 2026-12-25 04:09 | `aws amplifygen3 local init --type fullstack --app still-cold` |
| 2026-12-25 04:12 | `aws amplifygen3 local migration create --description "household fridge"` |
| 2026-12-25 14:10 | First `aws amplifygen3 deploy -e preview`: app created, 1 migration applied, built and live in 30 s. |
| 2026-12-25 14:13 | `test/live.mjs` against the preview address: two browsers, real accounts, real database, no failures. |
| 2026-12-25 20:00 | Security review of our own app: second migration (limits per household, who removed what, who may invite, repeated names) and `requireEmailVerification`. Tested locally, then deployed to preview at 19:54 UTC. |
| 2026-12-25 20:30 | New screen: an energy label with arrows, and a fridge that goes dark when the power is out. It replaces the kitchen drawn with WebGL. Tested locally, then deployed to preview. |
| 2026-12-27 02:40 | `test/live.mjs` against preview again, with two confirmed mailboxes: 18 of 18. |
| 2026-12-27 02:57 | `aws amplifygen3 deploy -e production`: 2 migrations applied, built and live in 28 s at https://still-cold.amplify.app |

SHA-256 of the installed `SKILL.md`: `14ff3d0279a0b3cd783ef6f13881cd97fbfe05a9ff7fe2bf0679a6974cfff551`

## What came from the skill

| Skill page | What it decided here |
|---|---|
| `backend-start.md`, `backend-local-setup.md` | Gen 3, one app with a static site and a managed Postgres backend |
| `backend-migrations-create.md` | The schema lives only in `migrations/`; owner ids are `text` |
| `backend-auth-grants-rls.md` | Every table has its grants, row level security and one policy per operation in the same file |
| `backend-auth-policies.md` | Membership is read through a function in a `private` schema, because a policy on `members` that reads `members` would recurse |
| `backend-page-with-login.md`, `backend-sdk-client.md`, `backend-sdk-auth.md` | How the page signs in, and which two values reach the browser |
| `core-routes.md` | Amplify settings cannot set headers for a static site, so the content security policy is written into the page |

## What existed before

The cold model, the food rules and a drawn kitchen, since replaced, were prototyped locally on 24 December, in the same project, and never published. They were moved into the Amplify app. The tables, permissions, sign-in and syncing between phones were written with the skill loaded.
