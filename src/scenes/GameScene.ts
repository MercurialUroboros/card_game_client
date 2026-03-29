import { Container, Graphics, Text } from "pixi.js";
import type { FederatedPointerEvent } from "pixi.js";
import type { ClientGameState, Card, StateUpdatePayload } from "../types";
import type { SocketService } from "../services/SocketService";
import {
  CardView,
  CARD_WIDTH,
  CARD_HEIGHT,
  BOARD_CARD_WIDTH,
  BOARD_CARD_HEIGHT,
} from "../components/CardView";

function easeInQuad(t: number): number {
  return t * t;
}

function easeOutQuad(t: number): number {
  return 1 - (1 - t) * (1 - t);
}

// Layout constants
const GAME_WIDTH = 1280;
const GAME_HEIGHT = 720;

const OPPONENT_HERO_Y = 40;
const OPPONENT_HAND_Y = 90;
const OPPONENT_BOARD_Y = 230;
const BOARD_DIVIDER_Y = 340;
const PLAYER_BOARD_Y = 450;
const PLAYER_HAND_Y = 600;
const PLAYER_HERO_Y = 690;

const CENTER_X = GAME_WIDTH / 2;
const HERO_RADIUS = 35;

const OPPONENT_HERO_ID = "hero";

interface DragState {
  type: "playCard" | "attack";
  cardView: CardView;
  originX: number;
  originY: number;
  offsetX: number;
  offsetY: number;
  // For attack drag
  attackerId?: string;
  arrowOriginX?: number;
  arrowOriginY?: number;
}

export class GameScene {
  public container: Container;

  private socket: SocketService;
  private state: ClientGameState;

  private boardLayer: Container;
  private handLayer: Container;
  private dragLayer: Container;

  private dragState: DragState | null = null;
  private insertionIndicator: Graphics | null = null;
  private attackArrow: Graphics | null = null;

  // Track opponent board card positions for attack targeting
  private opponentBoardCards: {
    card: Card;
    x: number;
    y: number;
    width: number;
    height: number;
  }[] = [];
  private opponentHeroPosition: {
    x: number;
    y: number;
    radius: number;
  } | null = null;

  // Track board card views by ID for animations
  private playerBoardCardViews = new Map<string, CardView>();
  private opponentBoardCardViews = new Map<string, CardView>();
  private playerBoardPositions = new Map<string, { x: number; y: number }>();
  // Animation queue
  private pendingUpdates: StateUpdatePayload[] = [];
  private isAnimating = false;
  // Skip animation for player attacks (already animated locally in handleAttackDrop)
  private skipNextHumanAttack = false;

  constructor(socket: SocketService, initialState: ClientGameState) {
    this.socket = socket;
    this.state = initialState;

    this.container = new Container();
    this.container.eventMode = "static";
    this.container.hitArea = { contains: (_x: number, _y: number) => true };

    this.boardLayer = new Container();
    this.handLayer = new Container();
    this.dragLayer = new Container();

    this.container.addChild(this.boardLayer);
    this.container.addChild(this.handLayer);
    this.container.addChild(this.dragLayer);

    // Pointer events for drag — use global events for reliable drag tracking
    this.container.on("globalpointermove", (e: FederatedPointerEvent) =>
      this.onPointerMove(e)
    );
    this.container.on("pointerup", (e: FederatedPointerEvent) =>
      this.onPointerUp(e)
    );
    this.container.on("pointerupoutside", (e: FederatedPointerEvent) =>
      this.onPointerUp(e)
    );
    this.container.on("globalpointerup", (e: FederatedPointerEvent) =>
      this.onPointerUp(e)
    );

    // Socket listeners
    this.socket.onStateUpdate((payload) => {
      this.pendingUpdates.push(payload);
      this.processNextUpdate();
    });

    this.socket.onGameOver((data) => {
      this.showGameOver(data.winner);
    });

    this.render();
  }

  private toLocal(e: FederatedPointerEvent): { x: number; y: number } {
    const stage = this.container.parent;
    if (!stage) return { x: e.global.x, y: e.global.y };
    const x = (e.global.x - stage.position.x) / stage.scale.x;
    const y = (e.global.y - stage.position.y) / stage.scale.y;
    return { x, y };
  }

  private render(): void {
    // Clear layers
    this.boardLayer.removeChildren();
    this.handLayer.removeChildren();

    this.opponentBoardCards = [];
    this.opponentHeroPosition = null;
    this.playerBoardCardViews.clear();
    this.opponentBoardCardViews.clear();

    this.renderBackground();
    this.renderOpponentHero();
    this.renderOpponentHand();
    this.renderOpponentBoard();
    this.renderBoardDivider();
    this.renderPlayerBoard();
    this.renderPlayerHand();
    this.renderPlayerHero();
    this.renderManaDisplays();
    this.renderDeckCounts();
    this.renderEndTurnButton();
    this.renderTurnIndicator();
  }

  private renderBackground(): void {
    const bg = new Graphics();
    bg.rect(0, 0, GAME_WIDTH, GAME_HEIGHT);
    bg.fill(0x1a1a2e);
    this.boardLayer.addChild(bg);
  }

  // --- Opponent Hero ---
  private renderOpponentHero(): void {
    const hero = new Graphics();
    hero.circle(CENTER_X, OPPONENT_HERO_Y, HERO_RADIUS);
    hero.fill(0x882222);
    hero.stroke({ width: 3, color: 0xcc4444 });
    hero.eventMode = "static";
    hero.cursor = "pointer";
    this.boardLayer.addChild(hero);

    const hpText = new Text({
      text: String(this.state.opponent.hp),
      style: {
        fontFamily: "Arial",
        fontSize: 20,
        fontWeight: "bold",
        fill: 0xffffff,
      },
    });
    hpText.anchor.set(0.5);
    hpText.position.set(CENTER_X, OPPONENT_HERO_Y);
    this.boardLayer.addChild(hpText);

    const label = new Text({
      text: "AI",
      style: { fontFamily: "Arial", fontSize: 11, fill: 0xcccccc },
    });
    label.anchor.set(0.5);
    label.position.set(CENTER_X, OPPONENT_HERO_Y - HERO_RADIUS - 10);
    this.boardLayer.addChild(label);

    this.opponentHeroPosition = {
      x: CENTER_X,
      y: OPPONENT_HERO_Y,
      radius: HERO_RADIUS,
    };
  }

  // --- Opponent Hand (face-down) ---
  private renderOpponentHand(): void {
    const handSize = this.state.opponent.handSize;
    const smallW = 50;
    const smallH = 70;
    const gap = 8;
    const totalWidth = handSize * smallW + (handSize - 1) * gap;
    const startX = CENTER_X - totalWidth / 2;

    for (let i = 0; i < handSize; i++) {
      const dummyCard: Card = {
        id: `opp-hand-${i}`,
        definitionId: "",
        name: "",
        manaCost: 0,
        attack: 0,
        health: 0,
        maxHealth: 0,
        color: "#333",
        canAttack: false,
        exhausted: true,
      };
      const cv = new CardView(dummyCard, {
        width: smallW,
        height: smallH,
        faceDown: true,
      });
      cv.position.set(
        startX + i * (smallW + gap),
        OPPONENT_HAND_Y - smallH / 2
      );
      this.boardLayer.addChild(cv);
    }
  }

  // --- Opponent Board ---
  private renderOpponentBoard(): void {
    const board = this.state.opponent.board;
    if (board.length === 0) return;

    const gap = 10;
    const totalWidth =
      board.length * BOARD_CARD_WIDTH + (board.length - 1) * gap;
    const startX = CENTER_X - totalWidth / 2;

    for (let i = 0; i < board.length; i++) {
      const card = board[i];
      const cv = new CardView(card, {
        width: BOARD_CARD_WIDTH,
        height: BOARD_CARD_HEIGHT,
      });
      const x = startX + i * (BOARD_CARD_WIDTH + gap);
      const y = OPPONENT_BOARD_Y - BOARD_CARD_HEIGHT / 2;
      cv.position.set(x, y);
      cv.eventMode = "static";
      this.boardLayer.addChild(cv);
      this.opponentBoardCardViews.set(card.id, cv);

      this.opponentBoardCards.push({
        card,
        x,
        y,
        width: BOARD_CARD_WIDTH,
        height: BOARD_CARD_HEIGHT,
      });
    }
  }

  // --- Board Divider ---
  private renderBoardDivider(): void {
    const divider = new Graphics();
    divider.moveTo(100, BOARD_DIVIDER_Y);
    divider.lineTo(GAME_WIDTH - 100, BOARD_DIVIDER_Y);
    divider.stroke({ width: 2, color: 0x444466 });
    this.boardLayer.addChild(divider);
  }

  // --- Player Board ---
  private renderPlayerBoard(): void {
    const board = this.state.player.board;
    this.playerBoardPositions.clear();
    if (board.length === 0) return;

    const isPlayerTurn = this.state.currentPlayer === "human";
    const gap = 10;
    const totalWidth =
      board.length * BOARD_CARD_WIDTH + (board.length - 1) * gap;
    const startX = CENTER_X - totalWidth / 2;

    for (let i = 0; i < board.length; i++) {
      const card = board[i];
      const cv = new CardView(card, {
        width: BOARD_CARD_WIDTH,
        height: BOARD_CARD_HEIGHT,
      });
      const x = startX + i * (BOARD_CARD_WIDTH + gap);
      const y = PLAYER_BOARD_Y - BOARD_CARD_HEIGHT / 2;
      cv.position.set(x, y);

      // Track for animations
      this.playerBoardPositions.set(card.id, {
        x: x + BOARD_CARD_WIDTH / 2,
        y: y + BOARD_CARD_HEIGHT / 2,
      });
      this.playerBoardCardViews.set(card.id, cv);
      cv.eventMode = "static";
      cv.cursor = "pointer";

      // Green glow if can attack
      if (card.canAttack && !card.exhausted && isPlayerTurn) {
        const glow = new Graphics();
        glow.roundRect(-4, -4, BOARD_CARD_WIDTH + 8, BOARD_CARD_HEIGHT + 8, 10);
        glow.fill({ color: 0x44ff44, alpha: 0.25 });
        glow.stroke({ width: 2, color: 0x44ff44, alpha: 0.7 });
        cv.addChildAt(glow, 0);

        // Attack drag start
        cv.on("pointerdown", (e: FederatedPointerEvent) => {
          e.stopPropagation();
          const local = this.toLocal(e);
          this.startAttackDrag(cv, card, local.x, local.y);
        });
      }

      this.boardLayer.addChild(cv);
    }
  }

  // --- Player Hand ---
  private renderPlayerHand(): void {
    const hand = this.state.player.hand;
    if (hand.length === 0) return;

    const gap = 10;
    const totalWidth = hand.length * CARD_WIDTH + (hand.length - 1) * gap;
    const startX = CENTER_X - totalWidth / 2;
    const isPlayerTurn = this.state.currentPlayer === "human";

    for (let i = 0; i < hand.length; i++) {
      const card = hand[i];
      const cv = new CardView(card, { width: CARD_WIDTH, height: CARD_HEIGHT });
      const x = startX + i * (CARD_WIDTH + gap);
      const y = PLAYER_HAND_Y - CARD_HEIGHT / 2;
      cv.position.set(x, y);
      cv.eventMode = "static";
      cv.cursor = "pointer";

      const canAfford = card.manaCost <= this.state.player.mana;

      // Dim if can't afford or not player's turn
      if (!canAfford || !isPlayerTurn) {
        cv.alpha = 0.5;
      }

      // Drag to play
      if (canAfford && isPlayerTurn) {
        cv.on("pointerdown", (e: FederatedPointerEvent) => {
          e.stopPropagation();
          const local = this.toLocal(e);
          this.startPlayCardDrag(cv, local.x, local.y);
        });
      }

      this.handLayer.addChild(cv);
    }
  }

  // --- Player Hero ---
  private renderPlayerHero(): void {
    const hero = new Graphics();
    hero.circle(CENTER_X, PLAYER_HERO_Y, HERO_RADIUS);
    hero.fill(0x226688);
    hero.stroke({ width: 3, color: 0x44aadd });
    this.boardLayer.addChild(hero);

    const hpText = new Text({
      text: String(this.state.player.hp),
      style: {
        fontFamily: "Arial",
        fontSize: 20,
        fontWeight: "bold",
        fill: 0xffffff,
      },
    });
    hpText.anchor.set(0.5);
    hpText.position.set(CENTER_X, PLAYER_HERO_Y);
    this.boardLayer.addChild(hpText);

    const label = new Text({
      text: "YOU",
      style: { fontFamily: "Arial", fontSize: 11, fill: 0xcccccc },
    });
    label.anchor.set(0.5);
    label.position.set(CENTER_X, PLAYER_HERO_Y + HERO_RADIUS + 12);
    this.boardLayer.addChild(label);
  }

  // --- Mana Displays ---
  private renderManaDisplays(): void {
    // Player mana
    const playerMana = new Text({
      text: `${this.state.player.mana}/${this.state.player.maxMana}`,
      style: {
        fontFamily: "Arial",
        fontSize: 18,
        fontWeight: "bold",
        fill: 0x4488ee,
      },
    });
    playerMana.anchor.set(0.5);
    playerMana.position.set(CENTER_X + HERO_RADIUS + 50, PLAYER_HERO_Y);
    this.boardLayer.addChild(playerMana);

    const playerManaLabel = new Text({
      text: "MANA",
      style: { fontFamily: "Arial", fontSize: 10, fill: 0x6688aa },
    });
    playerManaLabel.anchor.set(0.5);
    playerManaLabel.position.set(
      CENTER_X + HERO_RADIUS + 50,
      PLAYER_HERO_Y + 16
    );
    this.boardLayer.addChild(playerManaLabel);

    // Opponent mana
    const oppMana = new Text({
      text: `${this.state.opponent.mana}/${this.state.opponent.maxMana}`,
      style: {
        fontFamily: "Arial",
        fontSize: 18,
        fontWeight: "bold",
        fill: 0x4488ee,
      },
    });
    oppMana.anchor.set(0.5);
    oppMana.position.set(CENTER_X + HERO_RADIUS + 50, OPPONENT_HERO_Y);
    this.boardLayer.addChild(oppMana);

    const oppManaLabel = new Text({
      text: "MANA",
      style: { fontFamily: "Arial", fontSize: 10, fill: 0x6688aa },
    });
    oppManaLabel.anchor.set(0.5);
    oppManaLabel.position.set(
      CENTER_X + HERO_RADIUS + 50,
      OPPONENT_HERO_Y + 16
    );
    this.boardLayer.addChild(oppManaLabel);
  }

  // --- Deck Counts ---
  private renderDeckCounts(): void {
    // Player deck
    const playerDeck = new Graphics();
    playerDeck.roundRect(0, 0, 44, 60, 6);
    playerDeck.fill(0x334455);
    playerDeck.stroke({ width: 1, color: 0x556677 });
    playerDeck.position.set(GAME_WIDTH - 80, PLAYER_HAND_Y - 30);
    this.boardLayer.addChild(playerDeck);

    const playerDeckText = new Text({
      text: String(this.state.player.deckSize),
      style: {
        fontFamily: "Arial",
        fontSize: 16,
        fontWeight: "bold",
        fill: 0xffffff,
      },
    });
    playerDeckText.anchor.set(0.5);
    playerDeckText.position.set(GAME_WIDTH - 58, PLAYER_HAND_Y);
    this.boardLayer.addChild(playerDeckText);

    // Opponent deck
    const oppDeck = new Graphics();
    oppDeck.roundRect(0, 0, 44, 60, 6);
    oppDeck.fill(0x334455);
    oppDeck.stroke({ width: 1, color: 0x556677 });
    oppDeck.position.set(GAME_WIDTH - 80, OPPONENT_HAND_Y - 30);
    this.boardLayer.addChild(oppDeck);

    const oppDeckText = new Text({
      text: String(this.state.opponent.deckSize),
      style: {
        fontFamily: "Arial",
        fontSize: 16,
        fontWeight: "bold",
        fill: 0xffffff,
      },
    });
    oppDeckText.anchor.set(0.5);
    oppDeckText.position.set(GAME_WIDTH - 58, OPPONENT_HAND_Y);
    this.boardLayer.addChild(oppDeckText);
  }

  // --- End Turn Button ---
  private renderEndTurnButton(): void {
    const isPlayerTurn = this.state.currentPlayer === "human";
    const btnWidth = 120;
    const btnHeight = 50;
    const btnX = GAME_WIDTH - 90;
    const btnY = BOARD_DIVIDER_Y;

    const btn = new Graphics();
    btn.roundRect(-btnWidth / 2, -btnHeight / 2, btnWidth, btnHeight, 10);
    btn.fill(isPlayerTurn ? 0xcc9922 : 0x555555);
    btn.stroke({ width: 2, color: isPlayerTurn ? 0xeebb44 : 0x666666 });
    btn.position.set(btnX, btnY);
    btn.eventMode = "static";
    btn.cursor = isPlayerTurn ? "pointer" : "default";

    const btnText = new Text({
      text: "End Turn",
      style: {
        fontFamily: "Arial",
        fontSize: 16,
        fontWeight: "bold",
        fill: isPlayerTurn ? 0xffffff : 0x888888,
      },
    });
    btnText.anchor.set(0.5);
    btn.addChild(btnText);

    if (isPlayerTurn) {
      btn.on("pointerover", () => {
        btn.tint = 0xdddddd;
      });
      btn.on("pointerout", () => {
        btn.tint = 0xffffff;
      });
      btn.on("pointerdown", () => {
        this.socket.endTurn();
      });
    }

    this.boardLayer.addChild(btn);
  }

  // --- Turn Indicator ---
  private renderTurnIndicator(): void {
    const isPlayerTurn = this.state.currentPlayer === "human";
    const turnText = new Text({
      text: isPlayerTurn ? "YOUR TURN" : "OPPONENT'S TURN",
      style: {
        fontFamily: "Arial",
        fontSize: 18,
        fontWeight: "bold",
        fill: isPlayerTurn ? 0x44ff44 : 0xff6644,
      },
    });
    turnText.anchor.set(0, 0.5);
    turnText.position.set(20, BOARD_DIVIDER_Y);
    this.boardLayer.addChild(turnText);

    const turnNumber = new Text({
      text: `Turn ${this.state.turn}`,
      style: { fontFamily: "Arial", fontSize: 12, fill: 0x888888 },
    });
    turnNumber.anchor.set(0, 0.5);
    turnNumber.position.set(20, BOARD_DIVIDER_Y + 20);
    this.boardLayer.addChild(turnNumber);
  }

  // ========== DRAG: Play Card from Hand ==========

  private startPlayCardDrag(
    cardView: CardView,
    pointerX: number,
    pointerY: number
  ): void {
    // Remove card from hand layer — we'll put a clone in drag layer
    const clone = new CardView(cardView.cardData, {
      width: CARD_WIDTH,
      height: CARD_HEIGHT,
    });
    clone.position.set(cardView.position.x, cardView.position.y);
    clone.alpha = 0.85;

    this.dragLayer.addChild(clone);
    cardView.visible = false;

    this.dragState = {
      type: "playCard",
      cardView: clone,
      originX: cardView.position.x,
      originY: cardView.position.y,
      offsetX: pointerX - cardView.position.x,
      offsetY: pointerY - cardView.position.y,
    };
  }

  private startAttackDrag(
    cardView: CardView,
    card: Card,
    pointerX: number,
    pointerY: number
  ): void {
    const centerX = cardView.position.x + BOARD_CARD_WIDTH / 2;
    const centerY = cardView.position.y + BOARD_CARD_HEIGHT / 2;

    this.dragState = {
      type: "attack",
      cardView,
      originX: cardView.position.x,
      originY: cardView.position.y,
      offsetX: pointerX - cardView.position.x,
      offsetY: pointerY - cardView.position.y,
      attackerId: card.id,
      arrowOriginX: centerX,
      arrowOriginY: centerY,
    };
  }

  private onPointerMove(e: FederatedPointerEvent): void {
    if (!this.dragState) return;
    const local = this.toLocal(e);

    if (this.dragState.type === "playCard") {
      this.handlePlayCardMove(local.x, local.y);
    } else if (this.dragState.type === "attack") {
      this.handleAttackMove(local.x, local.y);
    }
  }

  private handlePlayCardMove(localX: number, localY: number): void {
    if (!this.dragState) return;

    // Move card to follow cursor
    this.dragState.cardView.position.set(
      localX - this.dragState.offsetX,
      localY - this.dragState.offsetY
    );

    // Show insertion indicator if in board area
    const inBoardArea = Math.abs(localY - PLAYER_BOARD_Y) < 80;

    // Remove old indicator
    if (this.insertionIndicator) {
      this.dragLayer.removeChild(this.insertionIndicator);
      this.insertionIndicator = null;
    }

    if (inBoardArea) {
      const insertIndex = this.getInsertionIndex(localX);
      this.drawInsertionIndicator(insertIndex);
    }
  }

  private getInsertionIndex(pointerX: number): number {
    const board = this.state.player.board;
    const gap = 10;
    const totalCards = board.length;

    if (totalCards === 0) return 0;

    const totalWidth = totalCards * BOARD_CARD_WIDTH + (totalCards - 1) * gap;
    const startX = CENTER_X - totalWidth / 2;

    for (let i = 0; i < totalCards; i++) {
      const cardCenterX =
        startX + i * (BOARD_CARD_WIDTH + gap) + BOARD_CARD_WIDTH / 2;
      if (pointerX < cardCenterX) return i;
    }
    return totalCards;
  }

  private drawInsertionIndicator(index: number): void {
    const board = this.state.player.board;
    const gap = 10;
    const totalCards = board.length;
    const totalWidth = totalCards * BOARD_CARD_WIDTH + (totalCards - 1) * gap;
    const startX = CENTER_X - totalWidth / 2;

    let indicatorX: number;
    if (totalCards === 0) {
      indicatorX = CENTER_X;
    } else if (index >= totalCards) {
      indicatorX = startX + totalCards * (BOARD_CARD_WIDTH + gap) - gap / 2;
    } else {
      indicatorX = startX + index * (BOARD_CARD_WIDTH + gap) - gap / 2;
    }

    const indicator = new Graphics();
    indicator.rect(
      indicatorX - 2,
      PLAYER_BOARD_Y - BOARD_CARD_HEIGHT / 2 - 5,
      4,
      BOARD_CARD_HEIGHT + 10
    );
    indicator.fill({ color: 0x44ff44, alpha: 0.8 });
    this.dragLayer.addChild(indicator);
    this.insertionIndicator = indicator;
  }

  private handleAttackMove(localX: number, localY: number): void {
    if (
      !this.dragState ||
      this.dragState.arrowOriginX == null ||
      this.dragState.arrowOriginY == null
    )
      return;

    // Clear old arrow
    if (this.attackArrow) {
      this.dragLayer.removeChild(this.attackArrow);
      this.attackArrow = null;
    }

    const arrow = new Graphics();
    const fromX = this.dragState.arrowOriginX;
    const fromY = this.dragState.arrowOriginY;

    // Draw line
    arrow.moveTo(fromX, fromY);
    arrow.lineTo(localX, localY);
    arrow.stroke({ width: 3, color: 0xff4444, alpha: 0.8 });

    // Arrowhead
    const angle = Math.atan2(localY - fromY, localX - fromX);
    const headLen = 15;
    arrow.moveTo(localX, localY);
    arrow.lineTo(
      localX - headLen * Math.cos(angle - Math.PI / 6),
      localY - headLen * Math.sin(angle - Math.PI / 6)
    );
    arrow.stroke({ width: 3, color: 0xff4444, alpha: 0.8 });
    arrow.moveTo(localX, localY);
    arrow.lineTo(
      localX - headLen * Math.cos(angle + Math.PI / 6),
      localY - headLen * Math.sin(angle + Math.PI / 6)
    );
    arrow.stroke({ width: 3, color: 0xff4444, alpha: 0.8 });

    this.dragLayer.addChild(arrow);
    this.attackArrow = arrow;
  }

  private onPointerUp(e: FederatedPointerEvent): void {
    if (!this.dragState) return;
    const local = this.toLocal(e);

    if (this.dragState.type === "playCard") {
      this.handlePlayCardDrop(local.x, local.y);
      this.cleanupDrag();
    } else if (this.dragState.type === "attack") {
      this.handleAttackDrop(local.x, local.y);
      // Don't cleanup here -- handleAttackDrop manages its own cleanup
    }
  }

  private handlePlayCardDrop(localX: number, localY: number): void {
    if (!this.dragState) return;

    const inBoardArea = Math.abs(localY - PLAYER_BOARD_Y) < 80;

    if (inBoardArea) {
      const insertIndex = this.getInsertionIndex(localX);
      const cardId = this.dragState.cardView.cardData.id;
      this.socket.playCard(cardId, insertIndex);
    }

    // Either way, re-render to reset visuals
    this.render();
  }

  private async handleAttackDrop(localX: number, localY: number): Promise<void> {
    if (!this.dragState || !this.dragState.attackerId) return;

    const targetId = this.findAttackTarget(localX, localY);

    if (targetId) {
      // Animate the attack locally first
      const attackerId = this.dragState.attackerId;
      this.cleanupDrag();

      // Find positions for animation
      const attackerPos = this.playerBoardPositions.get(attackerId);
      const attackerCard = this.state.player.board.find(
        (c) => c.id === attackerId
      );

      let targetPos: { x: number; y: number } | undefined;
      if (targetId === "hero") {
        targetPos = { x: CENTER_X, y: OPPONENT_HERO_Y };
      } else {
        const entry = this.opponentBoardCards.find(
          (e) => e.card.id === targetId
        );
        if (entry) {
          targetPos = {
            x: entry.x + entry.width / 2,
            y: entry.y + entry.height / 2,
          };
        }
      }

      if (attackerPos && targetPos && attackerCard) {
        const cv = this.playerBoardCardViews.get(attackerId);
        await this.playClashAnimation(
          attackerCard,
          attackerPos,
          targetPos,
          attackerCard.attack,
          cv
        );
      }

      // Flag to skip the server-response animation (we already played it)
      this.skipNextHumanAttack = true;
      // NOW send to server
      this.socket.attack(attackerId, targetId);
    } else {
      this.cleanupDrag();
    }

    this.render();
  }

  private findAttackTarget(localX: number, localY: number): string | null {
    // Check opponent board minions
    for (const entry of this.opponentBoardCards) {
      if (
        localX >= entry.x &&
        localX <= entry.x + entry.width &&
        localY >= entry.y &&
        localY <= entry.y + entry.height
      ) {
        return entry.card.id;
      }
    }

    // Check opponent hero
    if (this.opponentHeroPosition) {
      const dx = localX - this.opponentHeroPosition.x;
      const dy = localY - this.opponentHeroPosition.y;
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (dist <= this.opponentHeroPosition.radius + 10) {
        return OPPONENT_HERO_ID;
      }
    }

    return null;
  }

  private cleanupDrag(): void {
    this.dragLayer.removeChildren();
    this.dragState = null;
    this.insertionIndicator = null;
    this.attackArrow = null;
  }

  // ========== Animation System ==========

  private async processNextUpdate(): Promise<void> {
    if (this.isAnimating || this.pendingUpdates.length === 0) return;

    const payload = this.pendingUpdates.shift()!;
    const { state: newState, action } = payload;

    if (
      action?.type === "attack" &&
      action.data?.attackerId &&
      action.data?.targetId
    ) {
      // Skip animation for human attacks — already animated locally in handleAttackDrop
      if (action.player === "human" && this.skipNextHumanAttack) {
        this.skipNextHumanAttack = false;
        this.state = newState;
        this.render();
      } else {
        this.isAnimating = true;
        await this.animateAttack(
          action.player,
          action.data.attackerId,
          action.data.targetId,
          newState
        );
        this.isAnimating = false;
      }
    } else {
      this.state = newState;
      this.render();
    }

    // Process next queued update
    this.processNextUpdate();
  }

  private async animateAttack(
    attackerPlayer: string,
    attackerId: string,
    targetId: string,
    newState: ClientGameState
  ): Promise<void> {
    // Find attacker position from current state
    let attackerPos: { x: number; y: number } | undefined;
    let attackerCard: Card | undefined;

    if (attackerPlayer === "human") {
      attackerPos = this.playerBoardPositions.get(attackerId);
      attackerCard = this.state.player.board.find((c) => c.id === attackerId);
    } else {
      const entry = this.opponentBoardCards.find(
        (e) => e.card.id === attackerId
      );
      if (entry) {
        attackerPos = {
          x: entry.x + entry.width / 2,
          y: entry.y + entry.height / 2,
        };
        attackerCard = entry.card;
      }
    }

    // Find target position
    let targetPos: { x: number; y: number } | undefined;

    if (targetId === "hero") {
      targetPos =
        attackerPlayer === "human"
          ? { x: CENTER_X, y: OPPONENT_HERO_Y }
          : { x: CENTER_X, y: PLAYER_HERO_Y };
    } else {
      if (attackerPlayer === "human") {
        const entry = this.opponentBoardCards.find(
          (e) => e.card.id === targetId
        );
        if (entry) {
          targetPos = {
            x: entry.x + entry.width / 2,
            y: entry.y + entry.height / 2,
          };
        }
      } else {
        targetPos = this.playerBoardPositions.get(targetId);
      }
    }

    if (!attackerPos || !targetPos || !attackerCard) {
      this.state = newState;
      this.render();
      return;
    }

    // Find the actual rendered CardView
    const cv = attackerPlayer === "human"
      ? this.playerBoardCardViews.get(attackerId)
      : this.opponentBoardCardViews.get(attackerId);

    await this.playClashAnimation(
      attackerCard,
      attackerPos,
      targetPos,
      attackerCard.attack,
      cv
    );

    // Apply new state after animation
    this.state = newState;
    this.render();
  }

  private async playClashAnimation(
    _attackerCard: Card,
    _attackerPos: { x: number; y: number },
    targetPos: { x: number; y: number },
    damage: number,
    cardView?: CardView
  ): Promise<void> {
    // Move the actual card to the drag layer so it renders on top
    if (cardView) {
      const origParent = cardView.parent;
      if (origParent) origParent.removeChild(cardView);
      this.dragLayer.addChild(cardView);

      // Lunge toward target (180ms)
      await this.tweenTo(
        cardView,
        targetPos.x - BOARD_CARD_WIDTH / 2,
        targetPos.y - BOARD_CARD_HEIGHT / 2,
        180,
        easeInQuad
      );

      // Remove after impact — re-render will recreate it
      this.dragLayer.removeChild(cardView);
    }

    // Screen shake
    const origX = this.container.x;
    const origY = this.container.y;
    for (let i = 0; i < 4; i++) {
      this.container.x = origX + (Math.random() - 0.5) * 10;
      this.container.y = origY + (Math.random() - 0.5) * 10;
      await this.delay(25);
    }
    this.container.x = origX;
    this.container.y = origY;

    // Damage number splash
    const dmgText = new Text({
      text: `-${damage}`,
      style: {
        fontFamily: "Arial",
        fontSize: 36,
        fontWeight: "bold",
        fill: 0xff4444,
        stroke: { color: 0x000000, width: 4 },
      },
    });
    dmgText.anchor.set(0.5);
    dmgText.position.set(targetPos.x, targetPos.y);
    this.dragLayer.addChild(dmgText);

    // Float damage number upward and fade out
    await this.tweenTo(dmgText, targetPos.x, targetPos.y - 40, 400, easeOutQuad);
    await this.tweenAlpha(dmgText, 0, 200);
    this.dragLayer.removeChild(dmgText);
  }

  // ========== Tween Utilities ==========

  private tweenTo(
    target: Container,
    endX: number,
    endY: number,
    duration: number,
    easeFn: (t: number) => number
  ): Promise<void> {
    return new Promise((resolve) => {
      const startX = target.x;
      const startY = target.y;
      const startTime = performance.now();

      const update = () => {
        const elapsed = performance.now() - startTime;
        const t = Math.min(elapsed / duration, 1);
        const eased = easeFn(t);

        target.x = startX + (endX - startX) * eased;
        target.y = startY + (endY - startY) * eased;

        if (t < 1) {
          requestAnimationFrame(update);
        } else {
          resolve();
        }
      };
      requestAnimationFrame(update);
    });
  }

  private tweenAlpha(
    target: Container,
    endAlpha: number,
    duration: number
  ): Promise<void> {
    return new Promise((resolve) => {
      const startAlpha = target.alpha;
      const startTime = performance.now();

      const update = () => {
        const elapsed = performance.now() - startTime;
        const t = Math.min(elapsed / duration, 1);

        target.alpha = startAlpha + (endAlpha - startAlpha) * t;

        if (t < 1) {
          requestAnimationFrame(update);
        } else {
          resolve();
        }
      };
      requestAnimationFrame(update);
    });
  }

  private delay(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  // ========== Game Over Overlay ==========

  private showGameOver(winner: string): void {
    const isVictory = winner === "human";

    const overlay = new Graphics();
    overlay.rect(0, 0, GAME_WIDTH, GAME_HEIGHT);
    overlay.fill({ color: 0x000000, alpha: 0.7 });
    overlay.eventMode = "static";
    this.container.addChild(overlay);

    const resultText = new Text({
      text: isVictory ? "VICTORY" : "DEFEAT",
      style: {
        fontFamily: "Arial",
        fontSize: 72,
        fontWeight: "bold",
        fill: isVictory ? 0xffdd44 : 0xff4444,
        dropShadow: {
          color: 0x000000,
          blur: 8,
          distance: 4,
        },
      },
    });
    resultText.anchor.set(0.5);
    resultText.position.set(CENTER_X, GAME_HEIGHT / 2 - 30);
    this.container.addChild(resultText);

    const subText = new Text({
      text: isVictory ? "You defeated the AI!" : "The AI has defeated you.",
      style: { fontFamily: "Arial", fontSize: 24, fill: 0xcccccc },
    });
    subText.anchor.set(0.5);
    subText.position.set(CENTER_X, GAME_HEIGHT / 2 + 40);
    this.container.addChild(subText);
  }
}
