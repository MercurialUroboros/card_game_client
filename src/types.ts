export interface Card {
  id: string;
  definitionId: string;
  name: string;
  manaCost: number;
  attack: number;
  health: number;
  maxHealth: number;
  color: string;
  canAttack: boolean;
  exhausted: boolean;
}

export interface ClientGameState {
  roomId: string;
  turn: number;
  currentPlayer: "human" | "ai";
  phase: "waiting" | "playing" | "finished";
  winner?: "human" | "ai";
  player: {
    hp: number;
    mana: number;
    maxMana: number;
    hand: Card[];
    board: Card[];
    deckSize: number;
  };
  opponent: {
    hp: number;
    mana: number;
    maxMana: number;
    handSize: number;
    board: Card[];
    deckSize: number;
  };
}

export interface StateUpdatePayload {
  state: ClientGameState;
  action?: {
    type: string;
    player: string;
    data?: {
      attackerId?: string;
      targetId?: string;
      cardId?: string;
      boardIndex?: number;
    };
  };
}
