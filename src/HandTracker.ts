import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';

export class HandTracker {
  private handLandmarker: HandLandmarker | null = null;
  private video: HTMLVideoElement | null = null;
  private lastVideoTime = -1;
  public handPositions: { x: number; y: number }[] = [];
  public ready: boolean = false;
  private streamWidth = 640;
  private streamHeight = 480;

  async initialize(videoEl: HTMLVideoElement) {
    this.video = videoEl;
    
    const vision = await FilesetResolver.forVisionTasks(
      'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@latest/wasm'
    );
    
    this.handLandmarker = await HandLandmarker.createFromOptions(vision, {
      baseOptions: {
        modelAssetPath: 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task',
        delegate: 'GPU'
      },
      runningMode: 'VIDEO',
      numHands: 2,
      minHandDetectionConfidence: 0.5,
      minHandPresenceConfidence: 0.5,
      minTrackingConfidence: 0.5,
    });

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ 
        video: { width: this.streamWidth, height: this.streamHeight, facingMode: 'user' } 
      });
      this.video.srcObject = stream;
      
      await new Promise<void>((resolve) => {
        this.video!.onloadedmetadata = () => {
          this.streamWidth = this.video!.videoWidth;
          this.streamHeight = this.video!.videoHeight;
          this.video!.play();
          resolve();
        };
      });
      
      this.ready = true;
    } catch (err) {
      console.error("Camera access denied or failed:", err);
      throw err;
    }
  }

  detect(): { x: number; y: number }[] {
    if (!this.handLandmarker || !this.video || !this.ready) return [];

    let startTimeMs = performance.now();
    if (this.video.currentTime !== this.lastVideoTime) {
      this.lastVideoTime = this.video.currentTime;
      const results = this.handLandmarker.detectForVideo(this.video, startTimeMs);

      if (results.landmarks && results.landmarks.length > 0) {
        this.handPositions = results.landmarks.map(hand => {
          // Index finger tip is landmark 8
          const indexTip = hand[8];
          return {
            x: 1 - indexTip.x, // Mirror mode
            y: indexTip.y
          };
        });
      } else {
         this.handPositions = []; 
      }
    }
    
    return this.handPositions;
  }

  stop() {
    if (this.video && this.video.srcObject) {
      (this.video.srcObject as MediaStream).getTracks().forEach(t => t.stop());
    }
    if (this.handLandmarker) {
      this.handLandmarker.close();
    }
  }
}
