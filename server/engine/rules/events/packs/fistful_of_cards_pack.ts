import { CardRegistry } from "../../cards/card_registry";
import type { DiscardReason } from "../../../types/state";
import type { ExpansionEventPackDefinition } from "../event_rule_types";

const ABANDONED_MINE_TOP_REASONS = new Set<DiscardReason>([
  "PHASE_3_EXCESS",
  "RANCH_EXCHANGE",
  "JUDGEMENT_CHECK",
  "PEYOTE_WRONG",
]);

// Fistful of Cards expansion event rules
export const FISTFUL_OF_CARDS_PACK: ExpansionEventPackDefinition = {
  packId: "fistful_of_cards",
  rules: {
    EVENT_FOC_ABANDONED_MINE: {
      drawsFromDiscardPile: true,
      modifyDrawContext: (ctx) => {
        ctx.allowPedroDiscardDraw = false;
      },
      resolveDiscardDestination: (reason) =>
        ABANDONED_MINE_TOP_REASONS.has(reason) ? "DECK_TOP" : "DISCARD",
    },
    EVENT_FOC_AMBUSH: {
      usesAmbushDistance: true,
    },
    EVENT_FOC_BLOOD_BROTHERS: {
      allowsBloodBrothers: true,
    },
    EVENT_FOC_DEAD_MAN: {
      deadPlayerEntryPolicy: "DEAD_MAN",
      allowsDeadTurnEligibility: (state, player) =>
        !state.deadManReviveUsed && state.firstEliminatedPlayerId === player.id,
    },
    EVENT_FOC_FISTFUL_OF_CARDS: {
      turnStartHazard: "FISTFUL_BANG_PER_HAND",
    },
    EVENT_FOC_HARD_LIQUOR: {
      modifyDrawContext: (ctx) => {
        ctx.allowHardLiquorHeal = true;
      },
    },
    EVENT_FOC_LASSO: {
      negatesEquipment: true,
    },
    EVENT_FOC_LAW_OF_THE_WEST: {
      modifyDrawContext: (ctx) => {
        ctx.allowLawOfTheWest = true;
      },
    },
    EVENT_FOC_PEYOTE: {
      modifyDrawContext: (ctx) => {
        if (!ctx.player.isGhost) {
          ctx.overrideMode = "PEYOTE_GUESS";
        }
      },
    },
    EVENT_FOC_RANCH: {
      modifyDrawContext: (ctx) => {
        ctx.allowRanchExchange = true;
      },
    },
    EVENT_FOC_RICOCHET: {
      allowsRicochetTarget: true,
    },
    EVENT_FOC_RUSSIAN_ROULETTE: {
      onRevealEntry: (ctx) => {
        ctx.queueRussianRoulette();
      },
    },
    EVENT_FOC_SNIPER: {
      allowsSniperCombo: true,
    },
    EVENT_FOC_THE_JUDGE: {
      canPlayCard: (_state, _player, card) => {
        const isInPlayCard = CardRegistry.get(card)
          ? CardRegistry.isEquippableCard(card)
          : card.border === "blue" || card.border === "green";
        if (isInPlayCard) {
          return "The Judge forbids playing cards in front of any player";
        }
        return null;
      },
    },
    EVENT_FOC_VENDETTA: {
      onTurnEnd: (ctx) => ctx.resolveVendetta(),
    },
  },
};
