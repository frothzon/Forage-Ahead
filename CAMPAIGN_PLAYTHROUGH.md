# Fresh-save campaign playthrough

A Beastmaster started in empty file 1, completed the Awakening Vault, cleared the four regional dungeons, and defeated Vaelkor on Void Spire floor 20. The production build reopened the same file and displayed **Final Boss: Defeated** in the Expedition Record. [Victory screenshot](qa-artifacts/fresh-run/victory.png) · [Reopened record](qa-artifacts/fresh-run/victory-reloaded.png) · [Game-written save](qa-artifacts/fresh-run/victory-save.json)

| Milestone | What happened |
| --- | --- |
| Awakening Vault | Recovered the pickaxe, sword, shovel, and fishing rod. Won the ambush, activated the key sigils, and walked back to the exit. |
| Skull Crypt | Crafted a leather vest and built the western crossings. Used the small key, defeated the miniboss for the boss key, and returned with Malakor’s Necro Rod. |
| Sunken Tomb | Bridged the eastern islands, solved the bullseye room, and defeated the Sandspire Leviathan for the Thunder Rod. |
| Frost Cavern | Opened the northern route and defeated the Jotun Frost King for the Ice Rod. |
| Infernal Sanctum | Crossed Cinder Crossing, rested in cleared chambers, and defeated Ignis for the Fire Rod. |
| Void Spire 1–10 | Started at floor 1. The Emerald Wyrm killed the hero on floor 10. The earned checkpoint reopened floor 6, and the rematch unlocked floor 11. |
| Void Spire 11–20 | Defeated the floor-15 guardian, earned the Void Singularity Rod, and used it on the final ascent. The saved kill record contains one Ancient Black Dragon. |

### Fixes made on the route

- The western route needed eight bridge segments, which would have cost 64 wood under the original multiplier. A segment now costs four wood. The starter vest costs six wood, four gel, four berries, and 45 gold. The atlas explains how to bridge a claimed island.
- The tutorial now records kills and damage. Playtime includes the vault, dungeons, and houses. Revival increments the death count, and the dungeon HUD starts on the saved day.
- Returning from the dungeon could crash Canvas rendering because the old shoreline object rebuilt textures during overworld initialization. Clearing that object at shutdown fixed the return trip. A separate Canvas blend-mode issue hid terrain beneath the lighting layer. [Before](qa-artifacts/fresh-run/spire-checkpoint.png) · [After](qa-artifacts/fresh-run/spire-after-lighting-fix.png)
- Regional bosses now accept sword targeting and familiar attacks in their arenas. A hybrid boss uses a short contact reach for its melee strike. Its projectile keeps its ranged reach. Godslayer Mastery now applies its advertised damage bonus to eligible enemies.
- Equipping a newly earned rod could bind it to two hotbar slots. Equipping tutorial gear could also leave a duplicate in the bag. Newly earned gear occupies one place, and loading a file repairs repeated shortcuts.
- Cleared chambers now support Vitality recovery. Safe energy recovery is 2.2 per second, or 4.5 with Vitality, while combat recovery is 0.44. Each new Spire floor clear restores a quarter of maximum HP and a third of maximum energy, capped at maximum. Repeating a floor leaves its first-clear reward spent.
- The Spire now rotates through its existing enemy roster. Previously every floor in a tier spawned the first two entries. The guardian health bar now appears when the player engages it from the adjoining chamber.

### Run conditions and verification

World seed **455404314** came from ordinary hero creation. Browser automation steered using scene geometry and invoked the normal movement, combat, interaction, inventory, crafting, and purchase actions. The browser clock ran faster for repeated travel and combat. The file supplied all tools, resources, keys, levels, relics, and checkpoints through gameplay. Reloads to apply fixes and retries used the same browser profile and file. The development build initially exposed the tutorial menu tabs by default. The vault was played before using those menus, and the playthrough used no preset, debug grant, teleport, or save edit.

The victory save records **level 30**, **9 of 25 islands**, **349 kills**, and **1h 32m** of in-game time. The clock includes retries and playing time after the timing fix. The initial vault time was never recorded. The release build compiled and all **314 tests across 55 files** passed. [Timestamped playthrough log](qa-artifacts/fresh-run/journal.log)

