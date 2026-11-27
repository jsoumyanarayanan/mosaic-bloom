# Mosaic Bloom — path to 1M installs

## Reality check first
Reaching 1M installs in month one is rare. Studios that do it almost always have either a **paid user-acquisition budget** or **one video that blows up on TikTok/Shorts**. Puzzle installs on Android cost roughly $0.05–0.30 in tier-2/3 countries and $0.50–2+ in the US. At $0.15, 1M installs is about $150k. So the realistic plan is:

1. Prove retention is strong on a small budget.
2. Make every player a marketer: the share loop is already built in.
3. Make dozens of short videos and let the algorithm find the winner.
4. Reinvest ad revenue into user acquisition once LTV > CPI (lifetime value per player is higher than the cost per install).

## Numbers that must be true before you spend money
| Metric | Target | Why it matters |
|---|---|---|
| Day-1 retention | ≥ 40% | Below this, paid installs just leak away |
| Day-7 retention | ≥ 15% | Sign the Daily Art and streak loop is working |
| Session length | ≥ 8 min/day | Ad inventory |
| Share rate | ≥ 3% of Daily completions | Organic growth multiplier |
| Store page conversion | ≥ 30% | Icon and screenshots are doing their job |

## Next 4 weeks of product work (in order)
1. **Analytics.** Add Firebase Analytics with events: `level_start`, `level_win`, `level_fail`, `revive`, `share`, `daily_done`, `powerup_use`. You can't improve what you can't see.
2. **Content: at least 60 artworks.** Players binge levels, and 12 pictures will be gone on day one. Add them to `art.js`. Commission pixel artists or draw on 16×16 grids. Seasonal packs (Christmas, Diwali, Lunar New Year) are great reasons to push updates.
3. **Monetisation (AdMob).** Rewarded ad on *Free revive* (2nd+ revive) and on *+1 Bomb*. An interstitial only after level 5, and at most every 3 levels. Add a one-time **Remove ads** purchase. Never show an ad before the first win.
4. **Daily streak notification.** A local reminder at the player's usual play time: "Today's mystery painting is waiting 🎨". This is the biggest lever for day-7 retention.
5. **Play Games Services.** Leaderboard for Endless and for Daily Art piece counts, plus achievements.
6. **Localisation.** Store listing in at least 10 languages (es, pt-BR, hi, id, ru, tr, de, fr, ja, ko). Puzzle games grow fast in India, Brazil and Indonesia.

## Viral playbook
- **TikTok / Shorts / Reels:** post 2–3 videos a day for 30 days. Formats that work for puzzles:
  - "Satisfying" reveal: 15s of lines clearing and the picture blooming, no talking.
  - "Guess the painting before it's finished": comments drive reach.
  - Fail → revive → combo-splash comeback.
  - "Only 1% can paint this in under 20 pieces", using the Daily Art challenge.
- Add a **screen-record button** later. For now, the emoji share is the Wordle-style hook.
- **Creators:** send the app to 50–100 small puzzle/cozy-game creators (10k–200k followers). Small creators get the best return.
- **Communities:** r/AndroidGaming, r/puzzlevideogames, cozy-game Discords, and Product Hunt on launch day.

## App Store Optimisation
- **Title:** "Mosaic Bloom: Block Puzzle Art". Put the genre keywords in the title. Never use a competitor's name.
- **Short description:** "Clear lines to paint hidden pixel art! Relaxing block puzzle with daily challenges."
- **Screenshots:** first frame shows a half-painted picture with big text "Paint by clearing lines". The rest show the Daily streak, the gallery, and a combo splash.
- **Video:** a 20s preview using the best-performing TikTok cut.
- A/B test the icon in Play Console *Store listing experiments* from week 2.

## Launch timeline
| Week | Milestone |
|---|---|
| 0 | Play developer account ($25). Closed test with 12+ testers for 14 days (required for new personal accounts). Add analytics and 40+ artworks. |
| 2 | Production launch in 2–3 test countries (e.g. Philippines, Canada). Watch retention and fix the top drop-off level. |
| 3 | Go global. Start the daily video cadence and creator outreach. $20–50/day Google App Campaigns to seed algorithm data. |
| 4+ | Scale spend only on channels where day-7 LTV > CPI. Double down on whichever video format got traction. |
