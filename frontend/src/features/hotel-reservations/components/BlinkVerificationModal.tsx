import { useEffect, useRef, useState } from 'react';
import { Camera, RotateCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Modal } from '@/components/ui/common';
import { TurnstileVerification } from './TurnstileVerification';

const WASM_URL = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.3.0/wasm';
const MODEL_URL = 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';

export function BlinkVerificationModal({ onVerified, onCancel }: {
  onVerified: () => void;
  onCancel: () => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const stopRef = useRef<() => void>(() => {});
  const verifiedRef = useRef(onVerified);
  verifiedRef.current = onVerified;
  const [attempt, setAttempt] = useState(0);
  const [method, setMethod] = useState<'choose' | 'face' | 'turnstile'>('choose');
  const [count, setCount] = useState(0);
  const [message, setMessage] = useState('Starting camera…');
  const [error, setError] = useState('');

  useEffect(() => {
    if (method !== 'face') return;
    let cancelled = false;
    let stopped = false;
    let stream: MediaStream | undefined;
    let landmarker: { close: () => void } | undefined;
    let frame = 0;
    let closedAt = 0;
    let eyesClosed = false;
    let blinks = 0;
    let lastVideoTime = -1;
    let lastMessage = '';
    const say = (value: string) => {
      if (value !== lastMessage && !cancelled) { lastMessage = value; setMessage(value); }
    };
    const stop = () => {
      if (stopped) return;
      stopped = true;
      cancelled = true;
      cancelAnimationFrame(frame);
      stream?.getTracks().forEach(track => track.stop());
      if (videoRef.current) videoRef.current.srcObject = null;
      landmarker?.close();
      landmarker = undefined;
    };
    stopRef.current = stop;

    async function start() {
      try {
        if (!navigator.mediaDevices?.getUserMedia)
          throw new Error('Camera access requires a supported browser and a secure connection.');
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' }, audio: false });
        if (cancelled) { stream.getTracks().forEach(track => track.stop()); return; }
        const video = videoRef.current;
        if (!video) return;
        video.srcObject = stream;
        await video.play();
        say('Loading face detection…');
        const { FaceLandmarker, FilesetResolver } = await import('@mediapipe/tasks-vision');
        const vision = await FilesetResolver.forVisionTasks(WASM_URL);
        if (cancelled) return;
        const detector = await FaceLandmarker.createFromOptions(vision, {
          baseOptions: { modelAssetPath: MODEL_URL },
          runningMode: 'VIDEO',
          numFaces: 1,
          outputFaceBlendshapes: true,
        });
        landmarker = detector;
        if (cancelled) { detector.close(); landmarker = undefined; return; }
        say('Look at the camera and blink twice.');

        function scan() {
          if (cancelled || !video) return;
          if (video.readyState >= 2 && video.currentTime !== lastVideoTime) {
            lastVideoTime = video.currentTime;
            const result = detector.detectForVideo(video, performance.now());
            const scores = result.faceBlendshapes[0]?.categories;
            if (!scores) {
              eyesClosed = false;
              say('Place your face in the camera view.');
            } else {
              const left = scores.find(item => item.categoryName === 'eyeBlinkLeft')?.score ?? 0;
              const right = scores.find(item => item.categoryName === 'eyeBlinkRight')?.score ?? 0;
              if (!eyesClosed && left > 0.55 && right > 0.55) {
                eyesClosed = true;
                closedAt = performance.now();
              } else if (eyesClosed && left < 0.3 && right < 0.3) {
                eyesClosed = false;
                if (performance.now() - closedAt >= 50) {
                  blinks += 1;
                  setCount(blinks);
                  if (blinks >= 2) {
                    stop();
                    verifiedRef.current();
                    return;
                  }
                }
              }
              say(blinks === 1 ? 'One blink detected. Blink once more.' : 'Look at the camera and blink twice.');
            }
          }
          frame = requestAnimationFrame(scan);
        }
        frame = requestAnimationFrame(scan);
      } catch (cause) {
        if (!cancelled) {
          stream?.getTracks().forEach(track => track.stop());
          setError((cause as Error).message || 'Camera verification could not start.');
          say('Retry or use another verification method.');
        }
      }
    }
    void start();
    return stop;
  }, [attempt, method]);

  function retry() { stopRef.current(); setCount(0); setError(''); setMessage('Starting camera…'); setAttempt(value => value + 1); }
  function switchMethod(next: 'face' | 'turnstile') { stopRef.current(); setError(''); setMethod(next); }

  return <Modal title="Quick verification" onClose={onCancel} className="max-w-[520px]">
    {method === 'choose' ? <>
      <p className="mb-5 text-sm leading-6 text-muted">Choose how to verify before payment. Face verification checks two live blinks. No camera image or biometric result is saved.</p>
      <Button type="button" className="w-full" onClick={() => setMethod('face')}><Camera size={17} aria-hidden="true" />Verify with camera</Button>
      <div className="mt-3 text-center"><Button type="button" variant="link" size="sm" className="text-muted" onClick={() => setMethod('turnstile')}>Use another verification method</Button></div>
      <Button type="button" variant="ghost" size="sm" className="mt-3 w-full" onClick={onCancel}>Cancel</Button>
    </> : method === 'face' ? <>
      <p className="mb-4 text-sm leading-6 text-muted">Look at the camera and blink twice. No camera image or biometric result is saved.</p>
      <div className="relative overflow-hidden rounded-xl bg-navy-deep">
        <video ref={videoRef} className="aspect-[4/3] w-full object-cover [transform:scaleX(-1)]" autoPlay muted playsInline aria-label="Live camera preview" />
        <Camera className="pointer-events-none absolute bottom-3 right-3 text-white/75" size={20} aria-hidden="true" />
      </div>
      <p role="status" className="mb-1 mt-4 text-sm font-medium text-navy">{message} {count > 0 && `${count}/2`}</p>
      {error && <p role="alert" className="mb-0 text-sm text-danger">{error}</p>}
      <div className="mt-5 flex flex-wrap gap-2">
        <Button type="button" variant="outline" onClick={retry}><RotateCw size={16} aria-hidden="true" />Retry</Button>
        <Button type="button" variant="outline" onClick={onCancel}>Cancel</Button>
      </div>
      <Button type="button" variant="link" size="sm" className="mt-2 text-muted" onClick={() => switchMethod('turnstile')}>Use another verification method</Button>
    </> : <>
      <p className="mb-4 text-sm leading-6 text-muted">Complete the verification below to continue to payment without using your camera.</p>
      <TurnstileVerification onVerified={onVerified} />
      <div className="mt-5 flex flex-wrap gap-2">
        <Button type="button" variant="outline" onClick={() => switchMethod('face')}><Camera size={16} aria-hidden="true" />Use face verification</Button>
        <Button type="button" variant="outline" onClick={onCancel}>Cancel</Button>
      </div>
    </>}
  </Modal>;
}
