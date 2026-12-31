import type { ExpansionEventPackDefinition } from "../event_rule_types";

// High Noon expansion event rules
export const HIGH_NOON_PACK: ExpansionEventPackDefinition = {
  packId: "high_noon",
  rules: {
    EVENT_HN_BLESSING: {
      modifySuit: () => "hearts",
    },
    EVENT_HN_CURSE: {
      modifySuit: () => "spades",
    },
    EVENT_HN_GHOST_TOWN: {
      deadPlayerEntryPolicy: "GHOST_TOWN",
      allowsDeadTurnEligibility: () => true,
      modifyDrawContext: (ctx) => {
        if (ctx.player.isGhost) {
          ctx.overrideMode = "GHOST_TOWN";
        }
      },
    },
    EVENT_HN_GOLD_RUSH: {
      onRevealEntry: (ctx) => {
        ctx.emitDirectionChanged(-1);
      },
    },
    EVENT_HN_HANGOVER: {
      suppressesSkills: true,
    },
    EVENT_HN_HIGH_NOON: {
      turnStartHazard: "HIGH_NOON_DAMAGE",
    },
    EVENT_HN_SHOOTOUT: {
      modifyBangLimit: (_state, _player, baseLimit) => Math.max(baseLimit, 2),
    },
    EVENT_HN_THE_DALTONS: {
      onRevealEntry: (ctx) => {
        ctx.queueDaltonsDiscards();
      },
    },
    EVENT_HN_THE_DOCTOR: {
      onRevealEntry: (ctx) => {
        ctx.healLowestHpPlayers();
      },
    },
    EVENT_HN_THE_REVEREND: {
      disablesBeerRescue: true,
      canPlayCard: (_state, _player, card) =>
        card.name === "BEER" ? "The Reverend forbids playing BEER cards" : null,
    },
    EVENT_HN_THE_SERMON: {
      canPlayCard: (state, player, card) =>
        card.name === "BANG!" && state.turnPlayerId === player.id
          ? "The Sermon forbids playing BANG! during your turn"
          : null,
      modifyBangLimit: (state, player, baseLimit) =>
        state.turnPlayerId === player.id ? 0 : baseLimit,
    },
    EVENT_HN_THIRST: {
      modifyDrawContext: (ctx) => {
        ctx.drawDelta -= 1;
        ctx.disableSecondCardTrigger = true;
      },
    },
    EVENT_HN_TRAIN_ARRIVAL: {
      modifyDrawContext: (ctx) => {
        ctx.postDrawBonus += 1;
      },
    },
  },
};
