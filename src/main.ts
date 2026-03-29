import { Application } from 'pixi.js';
import { MenuScene } from './scenes/MenuScene';
import { GameScene } from './scenes/GameScene';
import { SocketService } from './services/SocketService';

export const GAME_WIDTH = 1280;
export const GAME_HEIGHT = 720;

async function init() {
  const app = new Application();

  await app.init({
    width: GAME_WIDTH,
    height: GAME_HEIGHT,
    backgroundColor: 0x1a1a2e,
    antialias: true,
    resolution: window.devicePixelRatio || 1,
    autoDensity: true,
  });

  document.body.appendChild(app.canvas);

  function resize() {
    const screenWidth = window.innerWidth;
    const screenHeight = window.innerHeight;
    const scale = Math.min(screenWidth / GAME_WIDTH, screenHeight / GAME_HEIGHT);
    const newWidth = Math.ceil(GAME_WIDTH * scale);
    const newHeight = Math.ceil(GAME_HEIGHT * scale);

    app.renderer.resize(screenWidth, screenHeight);
    app.stage.scale.set(scale);
    app.stage.position.set(
      (screenWidth - newWidth) / 2,
      (screenHeight - newHeight) / 2,
    );
  }

  window.addEventListener('resize', resize);
  resize();

  const socket = new SocketService();

  const menuScene = new MenuScene(() => {
    app.stage.removeChild(menuScene.container);
    socket.createGame();
  });
  app.stage.addChild(menuScene.container);

  socket.onGameStart((state) => {
    if (menuScene.container.parent) {
      app.stage.removeChild(menuScene.container);
    }
    const gameScene = new GameScene(socket, state);
    app.stage.addChild(gameScene.container);
  });
}

init();
