# Cursed Seas: expansion plan

Thirteen new cards and the effect phase they need.

Status: name, cards, rulings and settings all agreed on 2026-12-30. The cards and their art are in the game.

## The cards

| Card                    | Effect                                                                                                             | When it acts    |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------ | --------------- |
| **The Lookout**         | Secretly see one random card in an opponent's hand.                                                                | On play         |
| **The Navigator**       | If it leads, name the suit everyone must follow.                                                                   | On play         |
| **Fog Bank**            | Everyone after you plays any card face down, ignoring the led suit. Who played what stays hidden until the reveal. | On play         |
| **The Siren's Song**    | Choose a player who hasn't played yet. On their turn, they play a random legal card.                               | On play         |
| **Under the Table**     | Choose a player. You each secretly pick a card, then swap.                                                         | On play         |
| **Powder Keg**          | Destroys the highest number card in the trick. The next best card wins.                                            | On reveal       |
| **The Nethersea**       | Reverses who beats whom for this trick.                                                                            | On reveal       |
| **The Ship's Rat**      | Loses to everything but the Skull King. If a Mermaid is also in the trick, she wins.                               | On reveal       |
| **The Hydra**           | This trick counts as two tricks won.                                                                               | After the trick |
| **Ghost Ship**          | The previous trick is taken from its winner and given to this trick's winner.                                      | After the trick |
| **The Maelstrom**       | Everyone passes their hand to the left. Bids stay put.                                                             | After the trick |
| **Davy Jones' Ledger**  | Everyone passes their bid to the player on their right.                                                            | After the trick |
| **Message in a Bottle** | If you miss your bid by exactly one this round, you lose no points for it.                                         | Round scoring   |

### The Nethersea

The theme is an underworld sea where everything is upside down. It affects only the trick it is
played in.

| Normal                                     | In the Nethersea                           |
| ------------------------------------------ | ------------------------------------------ |
| High number beats low                      | Low beats high                             |
| Jolly Roger beats other suits              | Any other suit beats Jolly Roger           |
| Led suit beats off-suit                    | Off-suit beats led suit                    |
| Numbers beat Escapes                       | Escapes beat numbers                       |
| Characters beat numbers                    | Numbers beat characters                    |
| Skull King > Pirate > Mermaid > Skull King | Skull King > Mermaid > Pirate > Skull King |

### Message in a Bottle

- **Classic scoring:** missing the bid by exactly one scores 0 instead of a loss. This includes a
  failed zero bid, which would otherwise cost 10 × the cards dealt.
- **Rascal scoring:** a player who chose Cannonball and misses by one scores half points, as if they
  had chosen Grapeshot. Grapeshot already pays half, so it gains nothing.

## Lobby and Rules tab

**Lobby settings**

- The 13 cards share one section of their own, separate from the Tigress, Loot, Kraken and White Whale.
- Each card can be switched on or off, and one switch turns the whole set on or off.
- Every card is off by default.
- As with the current optional cards, the set's switch shows a mixed state when only some are on, the
  section heading counts how many are on, and only the host can change them.

**Rules tab**

- Cards that are on are listed with the others under "Cards", each with its picture, name and effect.
  They also come up in the search, and tapping one on the table opens its rule.
- Cards that are off are not listed. This differs from the current optional cards, which stay in the
  list marked "not in this game": 13 such rows would bury the cards in play.

## The effect phase

The engine currently pauses only after a trick, for the winning pirate's ability. These cards also
need a pause during the trick.

1. **On play.** The player makes their choice, or the effect starts at once. Then the next player goes.
2. **On reveal.** Effects change how the winner is decided. There is no prompt.
3. **After the trick.** Effects apply once the winner is known, before any pirate ability.

- After-trick effects resolve in the order they were played.
- When the timer runs out, a random valid choice is made.
- On the final trick of a round, Hydra, Ghost Ship and Davy Jones' Ledger still apply. Lookout, Under
  the Table and Maelstrom do nothing if there are no cards left to act on.

## Rulings

**General**

- There is one copy of each card.
- Every new card except the Nethersea and the Ship's Rat counts as an Escape when deciding the winner.
- Under the White Whale, the Rat counts as an Escape too. The other effects still happen.

**The Ship's Rat**

- Beating the Skull King earns +40, the same as a Mermaid.
- If the Skull King would win the trick, the Rat wins instead.

**The Nethersea**

- It can never win. As an Escape it would win its own trick almost every time.
- It applies to the whole trick, including cards played before it.
- Ties go to the last card played instead of the first.
- If only characters compete and all three kinds are present, the Skull King wins.
- The Rat beats everything except the Skull King. If he is in the trick, ignore the Rat and the best
  other card wins.
- With the Kraken, nobody wins. With the White Whale, the lowest number wins.
- Following suit is unchanged. Capture bonuses don't apply; 14s still score.

**The Navigator**

- Played later in the trick, it is a plain Escape.
- If nobody plays a number in the named suit or Jolly Roger, or a character, the Navigator wins as the
  first card played.

**Fog Bank**

- Card order is still tracked secretly, so ties and the led suit resolve as usual.
- On-play effects of face-down cards don't happen, because a prompt would give the card away.
  On-reveal, after-trick and scoring effects do.
- A Tigress played face down is still declared, secretly.

**Powder Keg**

- "Highest" means face value. Ties destroy Jolly Roger first, then the led suit, then the earliest
  card played.
- A destroyed 14 scores no bonus.
- Under the Nethersea it still destroys the highest number.

**The Siren's Song**

- If everyone else has already played, it is a plain Escape.
- If the random card needs a choice, the player still makes that choice. A Tigress is declared at
  random.

**The Hydra and Ghost Ship**

- If nobody wins the trick, neither card does anything.
- Ghost Ship also does nothing on the first trick, or if nobody won the previous one.
- Stealing a Hydra trick moves both tricks.
- Only the trick count moves. Bonuses stay with the original winner.

**Davy Jones' Ledger**

- Only the bid moves. Wagers and Cannonball/Grapeshot choices stay with their player.
- Harry's ability, if used after it, adjusts the bid the player now holds.

**Message in a Bottle**

- It protects whoever played it, using their bid at the end of the round.
- It also protects a Rascal of Roatán wager when the bid is missed by one.
- A miss is still a miss: classic bonuses and Loot alliances don't pay.
- In Rascal scoring with the Cannonball/Grapeshot option off, it only protects a wager.

## What the code needs

Engine (`packages/engine/src`):

- **`types.ts`, `cards.ts`:** new card kinds, added after id 74 so existing ids don't move, plus their
  options in `GameConfig`.
- **`reduce.ts`:** a phase for on-play choices. Under the Table has two players choosing at once, but
  the current ability phase allows one actor. After-trick effects must also run before the final
  trick is scored.
- **`trick.ts`:** a named led suit, free play under Fog Bank, Powder Keg, the Rat and the reversed order.
- **`scoring.ts`:** tricks won is currently a count of trick winners. Hydra and Ghost Ship need a
  trick's worth and its current owner stored separately from who won it.
- **`view.ts` and events:** face-down cards must never reach other players before the reveal. The
  `cardPlayed` event currently tells everyone the card. Lookout and swap results are private too.
- **`invariants.ts`:** cover the new trick counts and changed bids.

Elsewhere:

- **Bots:** choices for every prompt, and card tracking that copes with swapped and passed hands.
- **Server and protocol:** the new options in the room settings (`room.ts`, off by default) and in the
  message check (`messages.ts`), which rejects options it doesn't know.
- **Web:** prompts, face-down cards and card art. The lobby section goes in `Lobby.tsx`, beside
  `SpecialCards`. The rules go in `cardRules.ts`, and `Rules.tsx` must leave out new cards that are off,
  in both the list and the search.
- **Simulator:** games with every new card enabled.

## Suggested build order

Each step adds its cards' lobby switches and rules along with the cards, so nothing can be switched on
before it works.

1. **No prompts:** Ship's Rat, Powder Keg, The Nethersea, Message in a Bottle.
2. **After the trick:** Hydra, Ghost Ship, Maelstrom, Davy Jones' Ledger.
3. **On-play phase, one player choosing:** Navigator, Lookout, Siren's Song.
4. **Two players choosing, and hidden cards:** Under the Table, Fog Bank.
