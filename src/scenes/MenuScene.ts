import { Container, Graphics, Text } from 'pixi.js';

const GAME_WIDTH = 1280;
const GAME_HEIGHT = 720;

export class MenuScene {
  public container: Container;

  constructor(onPlay: () => void) {
    this.container = new Container();

    const title = new Text({
      text: 'Card Game',
      style: {
        fontFamily: 'Arial',
        fontSize: 64,
        fill: 0xffffff,
        fontWeight: 'bold',
      },
    });
    title.anchor.set(0.5);
    title.position.set(GAME_WIDTH / 2, GAME_HEIGHT / 3);
    this.container.addChild(title);

    const btnWidth = 280;
    const btnHeight = 70;
    const btn = new Graphics();
    btn.roundRect(-btnWidth / 2, -btnHeight / 2, btnWidth, btnHeight, 12);
    btn.fill(0x4a90d9);
    btn.position.set(GAME_WIDTH / 2, GAME_HEIGHT / 2 + 40);
    btn.eventMode = 'static';
    btn.cursor = 'pointer';

    const btnText = new Text({
      text: 'Play vs AI',
      style: {
        fontFamily: 'Arial',
        fontSize: 28,
        fill: 0xffffff,
        fontWeight: 'bold',
      },
    });
    btnText.anchor.set(0.5);
    btn.addChild(btnText);

    btn.on('pointerover', () => { btn.tint = 0xcccccc; });
    btn.on('pointerout', () => { btn.tint = 0xffffff; });
    btn.on('pointerdown', () => { onPlay(); });

    this.container.addChild(btn);
  }
}
