export const EMOJIS = {
  FRUITS: ['🍉', '🍎', '🍌', '🍓', '🥝', '🍊', '🍍', '🥭'],
  BOMB: '💣',
  SLASH: '✨',
};

export interface Point {
  x: number;
  y: number;
}

// Distance between a point P and line segment AB
export function distanceToSegment(p: Point, a: Point, b: Point): number {
  const l2 = (b.x - a.x) ** 2 + (b.y - a.y) ** 2;
  if (l2 === 0) return Math.hypot(p.x - a.x, p.y - a.y);
  
  let t = ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / l2;
  t = Math.max(0, Math.min(1, t));
  
  return Math.hypot(p.x - (a.x + t * (b.x - a.x)), p.y - (a.y + t * (b.y - a.y)));
}

export class GameObject {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  emoji: string;
  isBomb: boolean;
  rotation: number;
  vRot: number;
  isSliced: boolean;
  markedForDeletion: boolean;
  scale: number;

  constructor(x: number, y: number, canvasWidth: number, canvasHeight: number) {
    this.x = x;
    this.y = y;
    
    // Scale factor based on typical desktop vs mobile screen
    this.scale = Math.min(1, Math.max(0.5, canvasHeight / 800));

    // Explode outwards slightly depending on spawn x
    this.vx = (Math.random() - 0.5) * (canvasWidth * 0.005) + ((canvasWidth / 2 - x) * 0.005);
    
    // Initial jump designed to keep fruit mostly within view
    // Max height h = vy^2 / (2 * g). Gravity here is 0.25, so 2g = 0.5
    const targetHeight = canvasHeight * (0.6 + Math.random() * 0.25); // Peak at 60%-85% height
    this.vy = -Math.sqrt(targetHeight * 0.5); 

    this.radius = 40 * this.scale; // Emoji size scales down
    
    this.isBomb = Math.random() > 0.85;
    this.emoji = this.isBomb ? EMOJIS.BOMB : EMOJIS.FRUITS[Math.floor(Math.random() * EMOJIS.FRUITS.length)];
    
    this.rotation = Math.random() * Math.PI * 2;
    this.vRot = (Math.random() - 0.5) * 0.1;
    this.isSliced = false;
    this.markedForDeletion = false;
  }

  update() {
    this.x += this.vx;
    this.y += this.vy;
    this.vy += 0.25; // Gravity
    this.rotation += this.vRot;

    // Expand gravity for half-sliced parts if needed, but we typically swap them for particles
  }
}

export class Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  text: string;
  scale: number;

  constructor(x: number, y: number, text: string, scale: number = 1) {
    this.x = x;
    this.y = y;
    this.vx = (Math.random() - 0.5) * 10 * scale;
    this.vy = (Math.random() - 0.5) * 10 * scale;
    this.maxLife = 30 + Math.random() * 30;
    this.life = this.maxLife;
    this.text = text;
    this.scale = scale;
  }

  update() {
    this.x += this.vx;
    this.y += this.vy;
    this.vy += 0.5; // Gravity
    this.life--;
  }
}
