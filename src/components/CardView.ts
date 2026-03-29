import { Container, Graphics, Text } from 'pixi.js';
import type { Card } from '../types';

export const CARD_WIDTH = 100;
export const CARD_HEIGHT = 140;
export const BOARD_CARD_WIDTH = 90;
export const BOARD_CARD_HEIGHT = 120;

export interface CardViewOptions {
  width?: number;
  height?: number;
  faceDown?: boolean;
}

export class CardView extends Container {
  public cardData: Card;

  private readonly cardWidth: number;
  private readonly cardHeight: number;
  private readonly faceDown: boolean;

  private attackText: Text | null = null;
  private healthText: Text | null = null;

  constructor(card: Card, options: CardViewOptions = {}) {
    super();
    this.cardData = card;
    this.cardWidth = options.width ?? CARD_WIDTH;
    this.cardHeight = options.height ?? CARD_HEIGHT;
    this.faceDown = options.faceDown ?? false;

    this.draw();
  }

  private draw(): void {
    this.removeChildren();

    const bg = new Graphics();

    if (this.faceDown) {
      // Dark card back
      bg.roundRect(0, 0, this.cardWidth, this.cardHeight, 8);
      bg.fill(0x2a2a3e);
      bg.roundRect(4, 4, this.cardWidth - 8, this.cardHeight - 8, 6);
      bg.fill(0x3a3a5e);
      this.addChild(bg);

      // Cross-hatch pattern for card back
      const pattern = new Graphics();
      for (let i = 0; i < this.cardWidth + this.cardHeight; i += 12) {
        pattern.moveTo(i, 0);
        pattern.lineTo(0, i);
        pattern.stroke({ width: 1, color: 0x4a4a7e, alpha: 0.5 });
      }
      pattern.position.set(4, 4);
      // Mask to card bounds
      const maskGfx = new Graphics();
      maskGfx.roundRect(4, 4, this.cardWidth - 8, this.cardHeight - 8, 6);
      maskGfx.fill(0xffffff);
      pattern.mask = maskGfx;
      this.addChild(maskGfx);
      this.addChild(pattern);
      return;
    }

    // Face-up card
    const cardColor = this.parseColor(this.cardData.color);
    bg.roundRect(0, 0, this.cardWidth, this.cardHeight, 8);
    bg.fill(cardColor);
    // Inner border
    bg.roundRect(2, 2, this.cardWidth - 4, this.cardHeight - 4, 7);
    bg.stroke({ width: 1, color: 0xffffff, alpha: 0.3 });
    this.addChild(bg);

    // Mana cost — blue circle top-left
    const manaCircle = new Graphics();
    manaCircle.circle(16, 16, 14);
    manaCircle.fill(0x2266cc);
    manaCircle.stroke({ width: 2, color: 0x4488ee });
    this.addChild(manaCircle);

    const manaText = new Text({
      text: String(this.cardData.manaCost),
      style: {
        fontFamily: 'Arial',
        fontSize: 14,
        fontWeight: 'bold',
        fill: 0xffffff,
      },
    });
    manaText.anchor.set(0.5);
    manaText.position.set(16, 16);
    this.addChild(manaText);

    // Name — centered
    const nameText = new Text({
      text: this.cardData.name,
      style: {
        fontFamily: 'Arial',
        fontSize: Math.min(13, this.cardWidth / 6),
        fontWeight: 'bold',
        fill: 0xffffff,
        wordWrap: true,
        wordWrapWidth: this.cardWidth - 16,
        align: 'center',
      },
    });
    nameText.anchor.set(0.5);
    nameText.position.set(this.cardWidth / 2, this.cardHeight / 2 - 5);
    this.addChild(nameText);

    // Attack — orange circle bottom-left
    const atkCircle = new Graphics();
    atkCircle.circle(16, this.cardHeight - 16, 14);
    atkCircle.fill(0xcc8822);
    atkCircle.stroke({ width: 2, color: 0xeeaa44 });
    this.addChild(atkCircle);

    this.attackText = new Text({
      text: String(this.cardData.attack),
      style: {
        fontFamily: 'Arial',
        fontSize: 14,
        fontWeight: 'bold',
        fill: 0xffffff,
      },
    });
    this.attackText.anchor.set(0.5);
    this.attackText.position.set(16, this.cardHeight - 16);
    this.addChild(this.attackText);

    // Health — red circle bottom-right
    const hpCircle = new Graphics();
    hpCircle.circle(this.cardWidth - 16, this.cardHeight - 16, 14);
    hpCircle.fill(0xcc2222);
    hpCircle.stroke({ width: 2, color: 0xee4444 });
    this.addChild(hpCircle);

    this.healthText = new Text({
      text: String(this.cardData.health),
      style: {
        fontFamily: 'Arial',
        fontSize: 14,
        fontWeight: 'bold',
        fill: 0xffffff,
      },
    });
    this.healthText.anchor.set(0.5);
    this.healthText.position.set(this.cardWidth - 16, this.cardHeight - 16);
    this.addChild(this.healthText);
  }

  public updateStats(card: Card): void {
    this.cardData = card;

    if (this.attackText) {
      this.attackText.text = String(card.attack);
    }

    if (this.healthText) {
      this.healthText.text = String(card.health);
      // Color health red if below maxHealth
      if (card.health < card.maxHealth) {
        this.healthText.style.fill = 0xff4444;
      } else {
        this.healthText.style.fill = 0xffffff;
      }
    }
  }

  private parseColor(color: string): number {
    if (color.startsWith('#')) {
      return parseInt(color.slice(1), 16);
    }
    if (color.startsWith('0x')) {
      return parseInt(color, 16);
    }
    // Fallback color map for named colors
    const colorMap: Record<string, number> = {
      red: 0x8b2222,
      blue: 0x224488,
      green: 0x228b22,
      purple: 0x6b2fa0,
      orange: 0xcc6600,
      yellow: 0x998800,
      brown: 0x664422,
      gray: 0x555555,
      grey: 0x555555,
      white: 0xaaaaaa,
      black: 0x333333,
    };
    return colorMap[color.toLowerCase()] ?? 0x445566;
  }
}
