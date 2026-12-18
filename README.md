# Garden Stand — tower defense

Made for [Advent of AI Slop](https://advent-of-slop.quesma.com) day 18, "Tower defense"
("Create a game whose goal is to survive for a minute").

Evil porcelain gnomes are marching across the lawn to play in your fountain. You hold the
garden with frogs, vines, sprinklers and a marble statue. The first minute is the milestone;
the run is endless survival — it ends when the fountain runs dry.

## Playing it

- Place defenders on the grass beside the path: tap a card (or keys `1`–`4`), then tap the
  lawn. The ghost shows the range ring and whether the spot is legal.
- Tap a placed defender to upgrade it (3 levels), sell it (70% back), or cycle its target
  priority (first / last / closest / strongest / weakest).
- Gnomes that reach the fountain splash in and drink its water. Dry fountain = defeat.
  Shattered gnomes pay dew; every held wave pays a bonus.
- "Send wave" calls the next wave early for bonus dew. Pause anytime — you can build while
  paused. `F` toggles 2× speed, `P` pause, `N` send, `Esc` cancel.
- Tap a gnome for its exact hp, speed and slow state. The south gate opens at wave 7,
  telegraphed one wave ahead.

## Sources

Research that shaped the design (no data or assets are loaded from the network):

- [Siege of Centauri Dev Journal: What Makes A Good Tower Defense Game?](https://www.stardock.com/games/article/495008/siege-of-centauri-dev-journal-what-makes-a-good-tower-defense-game) — Stardock (2019): creep/tower/mission variety, anti-passivity, wave telegraphs, endless survival.
- [Optimizing Tower Defense for FOCUS and THINKING](https://www.fortressofdoors.com/optimizing-tower-defense-for-focus-and-thinking-defenders-quest/) — Lars Doucet, Defender's Quest (2014): one-screen board, total information, total time control, no lock-and-key enemies, no air units.
- [Enemy Waves in Games](https://scholarsail.com/reference/game-design/mechanics/combat/enemy-waves) — ScholarSail: wave/lull loop, escalation rules, early-call bonuses.
- [tower-defense playbook](https://github.com/gamedev-skills/awesome-gamedev-agent-skills/tree/main/skills/genres/tower-defense) — gamedev-skills: DPS-vs-HP sanity check, ~1.1–1.2× geometric HP growth, income-vs-HP curves, targeting priorities, failure modes.
- [Tower defense game design](https://www.positech.co.uk/cliffsblog/2012/10/18/tower-defense-game-design/) — Cliffski (2012) + comments: genre assumptions worth keeping (and the babysitting trap we avoided).
- [Garden gnome](https://en.wikipedia.org/wiki/Garden_gnome) — Wikipedia: the porcelain tradition (Gräfenroda, Thuringia) behind "porcelain gnomes that shatter".

Every pixel is procedural canvas vector art and every sound is WebAudio synthesis; the only
external thing on the page is the template's share badge.

## How it was made

- Agent: OpenCode; model: Qwen4 35B A3B (Basalt NVFP4).
- Tokens for the working session, as of the final push: 233,521 in / 214,475 out /
  0 reasoning / 31,782,941 cache-read.
- Rounds: 1 garden + paths + fountain + walkers; 2 towers/placement/upgrades/targeting;
  3 synthesized audio, juice and a tuned difficulty curve; 4 layout polish, README, preview.
- Balance came from headless probes with three scripted players (minimal, mediocre, good):
  all hold the first minute; minimal dies at wave 5, mediocre at wave 10, good at wave 14.
  Deaths come from the 1.12×/wave HP curve outgrowing a static board, not from spikes.
