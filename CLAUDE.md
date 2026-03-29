# Client — Vite + PixiJS v8

## Structure

```
src/
  main.ts                    — App init, PixiJS setup, letterbox scaling, scene management
  types.ts                   — Mirrored types from server (Card, ClientGameState, StateUpdatePayload)
  services/
    SocketService.ts         — Socket.io-client wrapper, callback-based event handling
  scenes/
    MenuScene.ts             — Title + "Play vs AI" button
    GameScene.ts             — Full game board, drag interactions, animations, state sync
  components/
    CardView.ts              — PixiJS card rendering (face-up with stats, face-down)
```

## TypeScript Config

Strict mode with `verbatimModuleSyntax: true` and `noUnusedParameters: true`:
- Use `import type` for type-only imports
- Prefix unused params with underscore (`_x`)

## Key Patterns

- **Letterbox scaling**: Game area is 1280x720, scales uniformly to fit window. Background fills full window.
- **Three-layer rendering**: `boardLayer` (static UI), `handLayer` (player hand), `dragLayer` (drag visuals, animations)
- **Drag interactions**: `pointerdown` on cards, `globalpointermove`/`globalpointerup` for tracking
- **Coordinate conversion**: `toLocal(e)` converts global pointer coords to game-local coords accounting for letterbox scaling: `(global - stage.position) / stage.scale`
- **State sync**: Full re-render on every server state update — `render()` clears layers and rebuilds from `this.state`
- **Animation queue**: `pendingUpdates` queue with `processNextUpdate()` — attack animations play before applying state

## Board Layout (Y positions)

```
OPPONENT_HERO_Y  = 40
OPPONENT_HAND_Y  = 90
OPPONENT_BOARD_Y = 230
BOARD_DIVIDER_Y  = 340
PLAYER_BOARD_Y   = 450
PLAYER_HAND_Y    = 600
PLAYER_HERO_Y    = 690
```

## CardView

- Draws from (0,0) to (width, height) — not centered
- Face-up: color fill + mana (blue, top-left), name (center), attack (orange, bottom-left), health (red, bottom-right)
- Face-down: dark pattern with cross-hatch
- Sizes: hand cards 100x140, board cards 90x120

## Building

```bash
npm run build    # TypeScript check + Vite build
npm run dev      # Dev server with HMR
```
