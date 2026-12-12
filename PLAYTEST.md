# Forage Ahead | Playtest and overhaul

Forage Ahead’s strongest idea is that one island can be a farm, a village and the staging ground for a dungeon run. The original campaign already had 25 islands, four hero classes with familiars, four regional dungeons and the Void Spire. I kept that campaign and concentrated the overhaul on what happens between its milestones. A short session can now end with a completed job, a discovery marked on the map, or an upgrade the player can feel on the next outing.

A subsequent Beastmaster playthrough completed the entire main campaign from an empty file, including the tutorial and all 20 Void Spire floors. The report records the fixes made during that run and the victory verified in the production build. [Full campaign playthrough](CAMPAIGN_PLAYTHROUGH.md)

## Playing the revised game

Choose a file and a hero. The Awakening Vault introduces the starter tools. Its **Skip Tutorial** button also grants those tools and leads to Emerald Origin. In the overworld, click the journal tracker or press **Q**. Choose a contract and play toward its displayed count. Open the journal again to collect the reward. **Field kit** spends the seals, and **Townsfolk** keeps the existing villager quests together.

Press **M** to open the atlas. Select an island to inspect its coastline, wildlife, survey and claim requirements. **Pin on minimap** marks a destination without buying it. The three survey specimens for each region can be gathered across different islands of the same biome. A completed survey grants one seal.

## What the original run exposed

| Area | What happened or what the code showed | Design consequence |
| --- | --- | --- |
| First launch | The source archive had the raw asset packs and music, but the runtime assets had to be generated manually. Phaser also queued the sprite images individually. | Development, test and production builds now check the generated assets. The boot loader reads 1,832 PNGs from one 4.47 MB art pack. |
| Early and middle game | Gathering, crafting, fighting and fishing already had working counters. A player working toward a distant island unlock had little information about which of those activities would pay off in the current session. | The journal offers three jobs per island day. Each starts from the player’s counter at acceptance, shows the remaining work and gives gold, XP and a guild seal. |
| Exploration | A new file stored its own world seed, but the island land generator always received the original fixed seed. The map gave little information about a destination before committing resources. | New files use their own repeatable coastlines. The atlas draws from the same land masks used for traversal and exposes claim costs and story locks before purchase. |
| Crafting | When a bag was full, a hand craft could consume ingredients, advance the craft counter and leave the player without its output. | Immediate crafts now check space after ingredients are consumed. The menu shows **Bag full** when the output cannot fit. |
| Passage of time | A new overworld scene constructed a day-one lighting clock. Market and villager systems could remember a later day in the same file. | The save owns one overworld clock. Returning from interiors or reloading resumes the saved day and time. Older files recover the latest supported day from their market and villager records. |
| Combat | Familiar critical hits could be rolled twice. Mark, pierce and critical-damage effects did not consistently reach the damage applied in both combat scenes. A tool tap could also open a nearby interaction while aiming at a node. | Both scenes use the same hit calculation. Familiar projectiles carry their critical result and pierce limit. An aimed tool swing takes priority over incidental interaction. |
| Endgame | The floor-20 reward logic made the Void Rod reward and the campaign-victory flag mutually exclusive. A player with a full bag could also clear a dungeon and miss the relic. | A final kill records victory independently of the rod reward. A recorded floor-20 clear repairs older victory flags. The Field kit can recover earned dungeon relics once a bag slot is free. |
| Presentation and QA | The Canvas renderer accepted clicks on save slots whose nine-slice panels were invisible. Five of eight baseline browser scenarios also reported a missing optional NPC dialogue pack. QA boot could clear ordinary saves on the same origin. | Canvas draws the same panel artwork as WebGL. Optional dialogue uses the bundled fallback when its pack is absent. QA and promotional sessions use separate save keys. |

## Progression and pacing

The day lasts six minutes of active world time at its default setting. Contracts stay active overnight. The one-payout-per-day limit applies on the day of collection, so a player can leave a dungeon or close the game without losing unfinished work. Offers scale with story chapter. The three field-kit upgrades each have three ranks, costing one, two and three seals. Each rank adds eight pixels of pickup reach, eight maximum energy or two gathering power.

Maxing the kit costs 18 seals. Completing all five regional surveys supplies five of them. The rest can come from any mix of fieldwork, workshop jobs and combat contracts, leaving room for different play styles. The main campaign still uses its existing dungeon, story and island gates.

The original pacing model estimated 11.47 hours for an optimized route, 15.05 hours for a standard route and 19.57 hours for a social/exploration route. These are projections from the repository’s simulator. It does not model the new contract rewards. The actual change to full-campaign completion time is unmeasured. [Pacing model](tools/pacing_sim.py)

## Verification

The original unit suite passed all 298 checks, while only three of eight baseline browser scenarios passed their full runtime-error checks. The original browser report preserves the failures and their assertions. [Baseline results](qa-artifacts/original-summary.json)

The revised production build compiles and all 309 unit tests pass across 55 test files. These include save migration, contract payout across dawn, duplicate survey rewards, field-kit pricing and full-bag crafting. The dungeon generator suite also checks solvability across 320 seeded layouts.

The ordinary-start playtest used the title screen to create a Beastmaster, entered the tutorial, dismissed the opening dialogue, used the skip exit, accepted a contract, saved and reopened the same adventure from its file card. A separate expedition run crafted an order through the hand-crafting UI, collected the payout, bought eight permanent energy, pinned an island and saved the result. Additional checks exercised harvest and pickup, farming, forge queues, weather, interiors, fishing, dungeon combat, and portrait and landscape touch layouts. The harvest check now requires a destroyed resource node and an actual inventory or coin gain.

All 10 browser scenarios passed in 84.1 seconds and produced 24 screenshots. The browser suite uses Chromium’s Canvas renderer without video capture. A separate WebGL check loaded the title and entered the overworld without runtime errors. The cold WebGL title check counted nine HTTP responses, including one art pack. This measures requests through title readiness. Image decoding and texture creation still happen on the client. Vite also reports an initial JavaScript bundle of roughly 816 KB gzipped.

The endgame playtest used a level-60 equipment preset, fought Vaelkor with relic rods and the Wyrmheart Greatsword and verified that the save contained the floor-20 victory. I also loaded a constructed legacy level-16 Sorcerer file through the ordinary menu and saved it again. It retained its hero level and fixed coastline, recovered day six from a villager record, and restored the victory flag for a previous floor-20 clear. Campaign coverage comes from milestone runs. Uninterrupted campaign timing, native Android performance and four complete class playthroughs remain unmeasured. [Browser results and screenshot gallery](qa-artifacts/report.html)

## Running locally

From this directory, run `npm ci` on a fresh checkout and `npm run dev` for development. The first asset preparation can take several minutes. For a production build use `npm run build`, then `npm run preview`.

Run `npm test` for the unit suite. To reproduce the browser checks, install Chromium with `npx playwright install chromium`, build the production bundle, then run `node tests/e2e/runner.mjs --canvas --no-video`.

