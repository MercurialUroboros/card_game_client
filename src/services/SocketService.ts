import { io, type Socket } from "socket.io-client";
import type { ClientGameState, StateUpdatePayload } from "../types";

export class SocketService {
  private socket: Socket;
  private gameStartCallbacks: ((state: ClientGameState) => void)[] = [];
  private stateUpdateCallbacks: ((payload: StateUpdatePayload) => void)[] = [];
  private gameOverCallbacks: ((data: { winner: string }) => void)[] = [];
  private errorCallbacks: ((data: { message: string }) => void)[] = [];

  constructor() {
    const serverUrl = import.meta.env.VITE_SERVER_URL || "http://localhost:3000";
    this.socket = io(serverUrl);

    this.socket.on("game-start", (state: ClientGameState) => {
      this.gameStartCallbacks.forEach((cb) => cb(state));
    });

    this.socket.on("state-update", (payload: StateUpdatePayload) => {
      this.stateUpdateCallbacks.forEach((cb) => cb(payload));
    });

    this.socket.on("game-over", (data: { winner: string }) => {
      this.gameOverCallbacks.forEach((cb) => cb(data));
    });

    this.socket.on("error", (data: { message: string }) => {
      this.errorCallbacks.forEach((cb) => cb(data));
    });
  }

  createGame() {
    this.socket.emit("create-game");
  }
  playCard(cardId: string, boardIndex: number) {
    this.socket.emit("play-card", { cardId, boardIndex });
  }
  attack(attackerId: string, targetId: string) {
    this.socket.emit("attack", { attackerId, targetId });
  }
  endTurn() {
    this.socket.emit("end-turn");
  }

  onGameStart(cb: (state: ClientGameState) => void) {
    this.gameStartCallbacks.push(cb);
  }
  onStateUpdate(cb: (payload: StateUpdatePayload) => void) {
    this.stateUpdateCallbacks.push(cb);
  }
  onGameOver(cb: (data: { winner: string }) => void) {
    this.gameOverCallbacks.push(cb);
  }
  onError(cb: (data: { message: string }) => void) {
    this.errorCallbacks.push(cb);
  }
}
