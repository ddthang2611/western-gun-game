import React from "react";
import type { Player } from "@core/domain/types";
import { resolveCardTacticalTag } from "@core/domain/cardTags";
import { getFixedEquipmentSlots } from "@core/domain/equipments";
import { useI18n } from "@core/i18n";
import {
  Badge,
  BulletMeter,
  Button,
  CardTooltipContent,
  CharacterPortrait,
  EquipmentSlotIcon,
  Panel,
} from "@shared-ui/primitives";
import { MobileBottomSheet } from "../../../components/MobileBottomSheet/MobileBottomSheet";
import { MobileCardPopover } from "../../../components/MobilePopover/MobileCardPopover";
import { MobileJudgementBadges } from "../../../components/MobileJudgementBadges/MobileJudgementBadges";
import "./MobileSheets.scss";

export interface MobilePlayerInspectorSheetProps {
  player: Player | null;
  equipmentNegated?: boolean;
  onClose: () => void;
}

export const MobilePlayerInspectorSheet: React.FC<
  MobilePlayerInspectorSheetProps
> = ({ player, equipmentNegated = false, onClose }) => {
  const { t, tCard, tChar, tRole } = useI18n();

  if (!player) return null;

  const isDead = Boolean(player.isDead || (player.hp <= 0 && !player.isGhost));
  const dist = player.distanceFromMe;
  const hasDistance = !isDead && typeof dist === "number" && dist < 99;
  const fixedSlots = getFixedEquipmentSlots(player.equipments);
  const subtitleParts = [
    player.isSheriff
      ? tRole("SHERIFF")
      : player.role
      ? tRole(player.role)
      : null,
    isDead ? t("modals.gameOver.eliminated") : `${player.hp}/${player.maxHp} HP`,
    t("table.handCount", { count: player.handCount }, `${player.handCount} cards`),
    hasDistance ? t("table.distance", { dist }, `Dist: ${dist}`) : null,
  ].filter(Boolean);

  return (
    <MobileBottomSheet isOpen={true} onClose={onClose}>
      <MobileBottomSheet.Header
        title={player.name}
        subtitle={subtitleParts.join(" · ")}
        extra={
          <div className="m-sheet__inspector-badges">
            {player.isGhost && (
              <Badge variant="danger">{t("table.ghostTag")}</Badge>
            )}
          </div>
        }
      />

      <MobileBottomSheet.Body>
        <Panel>
          <div className="m-sheet__inspector-character">
            <div className="m-sheet__inspector-chars">
              {player.characters.map((ch, idx) => {
                const charLoc = tChar(ch);
                return (
                  <div key={ch.id} className="m-sheet__inspector-char">
                    <MobileCardPopover
                      touchMode="hold"
                      title={charLoc.primary.name || ch.name}
                      content={
                        <CardTooltipContent
                          primaryDesc={charLoc.primary.desc || ch.desc}
                          secondaryDesc={charLoc.secondary?.desc}
                        />
                      }
                    >
                      <CharacterPortrait character={ch} size="console" />
                    </MobileCardPopover>
                    {idx === 0 && (
                      <MobileJudgementBadges
                        hasJail={Boolean(player.hasJail)}
                        hasDynamite={Boolean(player.hasDynamite)}
                        size="console"
                      />
                    )}
                  </div>
                );
              })}
            </div>
            <BulletMeter
              currentHp={player.hp}
              maxHp={player.maxHp}
              orientation="vertical"
              size="medium"
            />
          </div>
        </Panel>

        <Panel>
          <div className="m-sheet__section-label">
            {t("modals.picker.equipTitle", undefined, "Equipments")}
          </div>
          <div className="m-sheet__inspector-slots">
            {fixedSlots.map((slot) => {
              const card = slot.card;
              const loc = card ? tCard(card) : null;
              const tag = card ? resolveCardTacticalTag(card) : undefined;
              return (
                <div
                  key={slot.slotKey}
                  className={`m-sheet__inspector-slot ${
                    card ? "m-sheet__inspector-slot--filled" : ""
                  } ${
                    card && equipmentNegated
                      ? "m-sheet__inspector-slot--negated"
                      : ""
                  }`.trim()}
                >
                  {card && loc ? (
                    <MobileCardPopover
                      touchMode="hold"
                      title={loc.primary.name}
                      content={
                        <CardTooltipContent
                          tacticalTag={tag}
                          primaryDesc={loc.primary.desc}
                          secondaryTitle={loc.secondary?.name}
                          secondaryDesc={loc.secondary?.desc}
                          range={card.range}
                          suit={card.suit}
                          rank={card.rank}
                        />
                      }
                    >
                      <div className="m-sheet__inspector-slot-inner">
                        <EquipmentSlotIcon
                          slotKey={slot.slotKey}
                          active={true}
                          size={14}
                        />
                        <span>{loc.primary.name}</span>
                      </div>
                    </MobileCardPopover>
                  ) : (
                    <div
                      className="m-sheet__inspector-slot-inner m-sheet__inspector-slot-inner--empty"
                      aria-label={t(`equipSlots.${slot.slotKey}`, undefined, slot.label)}
                    >
                      <EquipmentSlotIcon slotKey={slot.slotKey} size={14} />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </Panel>

        {(player.greenCards?.length ?? 0) > 0 && (
          <Panel>
            <div className="m-sheet__section-label">
              {t("modals.picker.greenTitle", undefined, "Green Delay Cards")}
            </div>
            <div className="m-sheet__inspector-chips">
              {player.greenCards!.map((g) => {
                const loc = tCard(g.card);
                const tag = resolveCardTacticalTag(g.card);
                return (
                  <MobileCardPopover
                    key={g.card.id}
                    touchMode="hold"
                    title={loc.primary.name}
                    content={
                      <CardTooltipContent
                        tacticalTag={tag}
                        primaryDesc={loc.primary.desc}
                        secondaryTitle={loc.secondary?.name}
                        secondaryDesc={loc.secondary?.desc}
                        suit={g.card.suit}
                        rank={g.card.rank}
                      />
                    }
                  >
                    <span className="m-sheet__inspector-green">
                      {loc.primary.name}
                      {!g.isDelay ? " ✓" : ""}
                    </span>
                  </MobileCardPopover>
                );
              })}
            </div>
          </Panel>
        )}
      </MobileBottomSheet.Body>

      <MobileBottomSheet.Footer>
        <Button variant="secondary" onClick={onClose}>
          {t("common.close")}
        </Button>
      </MobileBottomSheet.Footer>
    </MobileBottomSheet>
  );
};
