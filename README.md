# Still Cold

When the power goes out, Still Cold tells you what in your fridge to eat first, what to freeze and what to throw away. It adds up the cold lost across every cut of the day, works without internet, and can be shared by everyone at home.

**Live: https://still-cold.amplify.app**

![Still Cold during a power cut: what to do on the right, the fridge with its light off in the middle](docs/still-cold.png)

Built with Claude Code and the AWS Amplify skill from the Agent Toolkit for AWS. The voice in the demo video is generated with Kokoro.

Try the sharing without an account on the page with two phones ([/two.html](https://still-cold.amplify.app/two.html)): switch off the internet on both, change something on each, and switch it back on.

## How it fits together

| Part | Where |
|---|---|
| The rules: how long the cold lasts and what is still safe | `src/engine.js`, `src/foods.js` |
| The page, the energy label and the fridge | `src/app.js`, `src/fridge.js`, `src/style.css` |
| Sharing between phones, with or without a connection | `src/sync.js`, `src/home.js` |
| Tables, permissions and what survives when two phones disagree | `migrations/` |
| The page with two phones | `two.html`, `src/two.js`, `src/demo-server.js` |
| Amplify Gen 3 settings | `amplify.jsonc` |

The phone never waits for the network. Changes are saved locally, sent when there is a connection and merged by the same three rules in the browser and in Postgres: the latest edit wins, a removal is final, and between equal edits the earliest spoilage stays.

Each household only reaches its own rows, through row level security. Signed-out visitors reach nothing. Invitations are kept as a hash and expire after 48 hours.

Inside a household, only the person who runs it can invite or remove people. Two members never show the same name, every removal keeps the name of whoever made it, and a household can store up to 1,000 foods and 10,000 reports; when it is full, what ended more than 90 days ago makes room. Accounts must confirm their email before they can sign in.

## Run it

    npm ci
    npm run dev                    # on this device only, no sharing
    aws amplifygen3 local run      # with the backend; needs Docker or Finch

## Test it

    npm test                       # rules, permissions and syncing, on real Postgres inside Node
    npm run test:ui                # two phones in a real browser; needs Playwright and Edge
    node test/live.mjs             # the same against a deployed preview, with two mailboxes of yours; see the top of the file

The tests replace the Amplify client and its sign-in with a stand-in. The database, migrations and row level security are real.

## Licenses

The code is MIT. The typeface is Archivo, under the SIL Open Font License (`public/archivo-OFL.txt`). The fridge and the food are our own renders and are covered by the same MIT license.

## Limits

This is a guide, not a lab. The fridge, freezer and storage-day limits come from FoodSafety.gov and USDA. The cold lost per door opening, the hot-kitchen rate, the recovery rate and the freezing time are our own estimates and have not been measured on real fridges. When in doubt, throw it out.
