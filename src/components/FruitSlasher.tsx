import React, { useEffect, useRef, useState } from 'react';
import { GameObject, Particle, Point, distanceToSegment, EMOJIS } from '../engine';
import { HandTracker } from '../HandTracker';
import { soundEngine } from '../audio';
import { RefreshCw, RotateCcw } from 'lucide-react';

type GameState = 'START' | 'PLAYING' | 'GAMEOVER' | 'LOADING';

export default function FruitSlasher() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  
  const [gameState, setGameState] = useState<GameState>('START');
  const [score, setScore] = useState(0);
  const [lives, setLives] = useState(3);
  const [highScore, setHighScore] = useState(0);
  
  // Game engine refs
  const objectsRef = useRef<GameObject[]>([]);
  const particlesRef = useRef<Particle[]>([]);
  const trailsRef = useRef<Point[][]>([[], []]);
  const animationFrameRef = useRef<number>();
  const handTrackerRef = useRef<HandTracker | null>(null);
  const difficultyRef = useRef<number>(1);
  const lastSpawnRef = useRef<number>(0);
  const isPlayingRef = useRef<boolean>(false);
  const currentLivesRef = useRef<number>(3);

  useEffect(() => {
    const savedScore = localStorage.getItem('fruitSlasherHighScore');
    if (savedScore) {
      setHighScore(parseInt(savedScore, 10));
    }
    
    // Resize handler
    const handleResize = () => {
      if (canvasRef.current) {
        canvasRef.current.width = window.innerWidth;
        canvasRef.current.height = window.innerHeight;
      }
    };
    window.addEventListener('resize', handleResize);
    handleResize();
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const startGame = async () => {
    soundEngine.init();
    setGameState('LOADING');
    if (!handTrackerRef.current) {
      handTrackerRef.current = new HandTracker();
    }
    
    try {
      if (!handTrackerRef.current.ready && videoRef.current) {
        await handTrackerRef.current.initialize(videoRef.current);
      }
      
      setScore(0);
      setLives(3);
      currentLivesRef.current = 3;
      objectsRef.current = [];
      particlesRef.current = [];
      trailsRef.current = [[], []];
      difficultyRef.current = 1;
      isPlayingRef.current = true;
      
      setGameState('PLAYING');
      lastSpawnRef.current = performance.now();
      
      if (animationFrameRef.current) cancelAnimationFrame(animationFrameRef.current);
      animationFrameRef.current = requestAnimationFrame(gameLoop);
    } catch (e) {
      console.error("Failed to start game", e);
      setGameState('START');
      alert("Could not start camera for hand tracking.");
    }
  };

  const gameLoop = (timestamp: number) => {
    const canvas = canvasRef.current;
    if (!canvas || !isPlayingRef.current) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Detect Hands
    const handPosArray = handTrackerRef.current?.detect() || [];
    
    // Process up to 2 hands
    for (let h = 0; h < 2; h++) {
      if (handPosArray[h]) {
        // Map hand position to canvas coords using a sensitivity multiplier
        const sensitivityX = 1.6;
        const sensitivityY = 1.4;
        
        const cx = (0.5 + (handPosArray[h].x - 0.5) * sensitivityX) * canvas.width;
        const cy = (0.5 + (handPosArray[h].y - 0.5) * sensitivityY) * canvas.height;
        
        trailsRef.current[h].push({ x: cx, y: cy });
        if (trailsRef.current[h].length > 8) {
          trailsRef.current[h].shift();
        }
      } else {
        // Fade trail if no hand detected for this index
        if (trailsRef.current[h].length > 0) trailsRef.current[h].shift();
      }
    }

    // Spawn Logic
    if (timestamp - lastSpawnRef.current > 1500 / difficultyRef.current) {
      const count = 1 + Math.floor(Math.random() * 2 * difficultyRef.current);
      for (let i = 0; i < count; i++) {
        const span = canvas.width * 0.95; // Use 95% of full width
        const x = (canvas.width / 2) - (span / 2) + Math.random() * span;
        objectsRef.current.push(new GameObject(x, canvas.height + 50, canvas.width, canvas.height));
      }
      lastSpawnRef.current = timestamp;
      difficultyRef.current = Math.min(3.0, difficultyRef.current + 0.02);
    }

    // Clear background
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    let livesLostThisFrame = 0;
    
    // Update & Draw Objects
    for (let i = objectsRef.current.length - 1; i >= 0; i--) {
      const obj = objectsRef.current[i];
      obj.update();

      // Check collision with trails
      if (!obj.isSliced) {
        for (let h = 0; h < 2; h++) {
          const trail = trailsRef.current[h];
          if (trail.length >= 2 && !obj.isSliced) {
            for (let j = 0; j < trail.length - 1; j++) {
              const pt1 = trail[j];
              const pt2 = trail[j+1];
              const dist = distanceToSegment({ x: obj.x, y: obj.y }, pt1, pt2);
              
              if (dist < obj.radius) {
                obj.isSliced = true;
                obj.markedForDeletion = true;
                
                if (obj.isBomb) {
                  soundEngine.playExplosion();
                  livesLostThisFrame += 3;
                  for (let k = 0; k < 20; k++) particlesRef.current.push(new Particle(obj.x, obj.y, '💥', obj.scale));
                } else {
                  soundEngine.playSlice();
                  setScore(s => s + 10);
                  for (let k = 0; k < 5; k++) particlesRef.current.push(new Particle(obj.x, obj.y, '💦', obj.scale));
                  particlesRef.current.push(new Particle(obj.x, obj.y, obj.emoji, obj.scale));
                  particlesRef.current.push(new Particle(obj.x, obj.y, obj.emoji, obj.scale));
                }
                break; // Break trail points loop
              }
            }
          }
        }
      }

      // Drop off screen
      if (obj.y > canvas.height + 100 && obj.vy > 0) {
        obj.markedForDeletion = true;
        if (!obj.isBomb && !obj.isSliced) {
          livesLostThisFrame += 1;
        }
      }

      if (!obj.markedForDeletion) {
        ctx.save();
        ctx.translate(obj.x, obj.y);
        ctx.rotate(obj.rotation);
        ctx.font = `${obj.radius * 2}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(obj.emoji, 0, 0);
        ctx.restore();
      } else {
        objectsRef.current.splice(i, 1);
      }
    }

    // Update & Draw Particles
    for (let i = particlesRef.current.length - 1; i >= 0; i--) {
      const p = particlesRef.current[i];
      p.update();
      if (p.life <= 0) {
        particlesRef.current.splice(i, 1);
        continue;
      }
      ctx.save();
      ctx.globalAlpha = p.life / p.maxLife;
      ctx.translate(p.x, p.y);
      ctx.font = `${24 * p.scale}px sans-serif`; // smaller emoji
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(p.text, 0, 0);
      ctx.restore();
    }

    // Draw Trails
    for (let h = 0; h < 2; h++) {
      const trail = trailsRef.current[h];
      if (trail.length > 1) {
        ctx.beginPath();
        ctx.moveTo(trail[0].x, trail[0].y);
        for (let i = 1; i < trail.length; i++) {
          ctx.lineTo(trail[i].x, trail[i].y);
        }
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.8)';
        ctx.lineWidth = Math.max(6, 12 * (canvas.height / 800)); // Scale trail thickness dynamically
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.shadowColor = 'rgba(255, 255, 255, 1)';
        ctx.shadowBlur = 15;
        ctx.stroke();
        ctx.shadowBlur = 0; // reset
      }
    }

    // Check lives updates safely without triggering render loop
    if (livesLostThisFrame > 0) {
      currentLivesRef.current -= livesLostThisFrame;
      setLives(currentLivesRef.current);
      if (currentLivesRef.current <= 0) {
        handleGameOver();
      }
    }

    // Continue loop if not game over
    if (isPlayingRef.current) {
      animationFrameRef.current = requestAnimationFrame(gameLoop);
    }
  };

  const handleGameOver = () => {
    isPlayingRef.current = false;
    setGameState('GAMEOVER');
    if (animationFrameRef.current) cancelAnimationFrame(animationFrameRef.current);
    
    setScore(currScore => {
      setHighScore(prevHigh => {
        if (currScore > prevHigh) {
          localStorage.setItem('fruitSlasherHighScore', currScore.toString());
          return currScore;
        }
        return prevHigh;
      });
      return currScore;
    });
  };

  // Safe unmount
  useEffect(() => {
    return () => {
      if (animationFrameRef.current) cancelAnimationFrame(animationFrameRef.current);
      if (handTrackerRef.current) handTrackerRef.current.stop();
    };
  }, []);

  return (
    <div className="relative w-full h-screen overflow-hidden flex flex-col font-sans select-none bg-[#064e3b] bg-[radial-gradient(circle_at_center,_#065f46_0%,_#064e3b_100%)] text-white">
      {/* Portrait Blocker Overlay */}
      <div className="hidden portrait:flex fixed inset-0 z-[100] bg-emerald-900 border-8 border-orange-500 items-center justify-center flex-col text-center p-8">
        <RotateCcw className="w-16 h-16 text-orange-400 mb-6 animate-spin-slow" />
        <h2 className="text-3xl md:text-5xl font-black text-white mb-4">Rotate Device</h2>
        <p className="text-lg md:text-xl text-emerald-100 max-w-sm">
          Please turn your device horizontally to play Fruit Slasher.
        </p>
      </div>

      {/* Aesthetic Vignette */}
      <div className="absolute inset-0 pointer-events-none shadow-[inset_0_0_150px_rgba(0,0,0,0.4)] z-50"></div>
      
      {/* Bamboo Texture Border (Bottom) */}
      <div className="absolute bottom-0 w-full h-8 bg-orange-200 border-t-4 border-orange-300 flex items-center justify-center opacity-30 z-10 pointer-events-none"></div>

      {/* Hidden Video for MediaPipe */}
      <video
        ref={videoRef}
        className="hidden"
        playsInline
      />

      {/* Main Game Screen */}
      <canvas
        ref={canvasRef}
        className="absolute top-0 left-0 w-full h-full pointer-events-none z-10"
      />

      {/* UI Overlay */}
      <div className="absolute top-0 left-0 w-full h-full pointer-events-none p-4 md:p-8 flex flex-col justify-between z-20">
        
        {/* Top HUD */}
        <div className="flex justify-between items-start">
          <div className="flex flex-col">
            <div className="text-orange-400 text-[10px] md:text-xs font-bold uppercase tracking-widest mb-1">Current Score</div>
            <div className="text-white text-4xl md:text-6xl font-black italic drop-shadow-[0_4px_0_rgba(0,0,0,0.5)]">{score}</div>
          </div>
          
          <div className="flex flex-col items-end">
            <div className="flex gap-1 md:gap-2 mb-2 md:mb-3">
              {[...Array(3)].map((_, i) => (
                <span key={i} className={`text-2xl md:text-4xl drop-shadow-md ${i < lives ? 'text-red-500' : 'text-gray-400 opacity-50'}`}>
                  {i < lives ? '❤️' : '🖤'}
                </span>
              ))}
            </div>
            <div className="bg-black/30 backdrop-blur-md rounded-full px-4 md:px-6 py-1 md:py-2 border border-white/10 text-xs md:text-base">
              <span className="text-orange-300 text-[10px] md:text-xs font-bold uppercase tracking-widest mr-2">Best</span>
              <span className="text-white font-bold">{highScore}</span>
            </div>
          </div>
        </div>

        {/* Start / Game Over Screens */}
        <div className="flex-1 flex items-center justify-center pointer-events-auto mt-[-10%] z-30">
          {gameState === 'START' && (
            <div className="bg-emerald-900/80 backdrop-blur-md p-6 md:p-8 rounded-2xl border border-emerald-600 text-center shadow-2xl animate-in fade-in zoom-in duration-500 max-w-[90%] md:max-w-none">
              <h1 className="text-3xl md:text-5xl font-black text-transparent bg-clip-text bg-gradient-to-r from-yellow-400 to-orange-500 mb-2 md:mb-4 drop-shadow">
                FRUIT SLASHER
              </h1>
              <p className="text-sm md:text-base text-emerald-100 mb-6 md:mb-8 max-w-xs md:max-w-sm mx-auto">
                Use your index finger in front of the camera to slash the fruits! Avoid the bombs.
              </p>
              <button
                onClick={startGame}
                className="bg-orange-500 hover:bg-orange-600 text-sm md:text-base text-white px-6 md:px-8 py-2 md:py-3 rounded-xl md:rounded-2xl font-bold shadow-lg transform active:scale-95 transition-all"
              >
                START GAME
              </button>
            </div>
          )}

          {gameState === 'LOADING' && (
            <div className="text-center animate-pulse drop-shadow bg-emerald-900/80 backdrop-blur-md p-6 md:p-8 rounded-2xl border border-emerald-600 max-w-[90%]">
              <RefreshCw className="w-8 md:w-12 h-8 md:h-12 animate-spin mx-auto mb-4 text-orange-400" />
              <p className="text-sm md:text-xl font-medium tracking-widest text-emerald-100">INITIALIZING CAMERA...</p>
            </div>
          )}

          {gameState === 'GAMEOVER' && (
            <div className="bg-emerald-900/90 backdrop-blur-lg p-6 md:p-8 rounded-2xl border border-emerald-600 text-center shadow-2xl animate-in fade-in zoom-in duration-500 max-w-[90%]">
              <h1 className="text-3xl md:text-5xl font-black text-red-500 mb-2 drop-shadow">GAME OVER</h1>
              <p className="text-xl md:text-2xl text-yellow-400 mb-4 md:mb-6 font-bold">Final Score: {score}</p>
              <button
                onClick={startGame}
                className="bg-orange-500 hover:bg-orange-600 text-sm md:text-base text-white font-bold py-2 md:py-3 px-6 md:px-8 rounded-xl md:rounded-2xl shadow-lg transform active:scale-95 transition-all"
              >
                PLAY AGAIN
              </button>
            </div>
          )}
        </div>

        {/* Footer Controls / Hint */}
        {gameState === 'PLAYING' && (
          <div className="absolute bottom-6 md:bottom-12 left-0 w-full flex flex-col items-center gap-3 md:gap-4 z-20">
            <div className="flex flex-wrap justify-center items-center gap-2 md:gap-4 pointer-events-auto">
              <div className="bg-emerald-800/80 backdrop-blur-lg border border-emerald-600 px-4 md:px-6 py-2 md:py-3 rounded-xl md:rounded-2xl flex items-center gap-2 md:gap-3">
                <div className="w-2 md:w-3 h-2 md:h-3 bg-green-400 rounded-full animate-pulse"></div>
                <span className="text-emerald-100 text-[10px] md:text-sm font-semibold uppercase tracking-wider">MediaPipe Active</span>
              </div>
              <button 
                onClick={handleGameOver}
                className="bg-orange-500 hover:bg-orange-600 text-white px-4 md:px-8 py-2 md:py-3 rounded-xl md:rounded-2xl text-xs md:text-base font-bold shadow-lg transform active:scale-95"
              >
                END GAME
              </button>
            </div>
            <p className="text-emerald-200/50 text-[10px] md:text-xs font-medium tracking-widest uppercase mb-2 md:mb-6 px-4 text-center">
              Wave your hand to slice fruits &bull; Avoid the bombs
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
