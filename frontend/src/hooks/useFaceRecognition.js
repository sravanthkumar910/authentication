import { useCallback, useEffect, useRef, useState } from "react";

const MODEL_URL = "/models"; // place face-api.js models in public/models/
const FACE_RECOGNITION_ENABLED = process.env.REACT_APP_ENABLE_FACE_RECOGNITION === "true";

let modelsLoaded = false;

const loadFaceApiModels = async () => {
  if (modelsLoaded) return;
  const faceapi = await import("face-api.js");
  await Promise.all([
    faceapi.nets.tinyFaceDetector.loadFromUri(MODEL_URL),
    faceapi.nets.faceLandmark68Net.loadFromUri(MODEL_URL),
    faceapi.nets.faceRecognitionNet.loadFromUri(MODEL_URL),
  ]);
  modelsLoaded = true;
  return faceapi;
};

export const useFaceRecognition = () => {
  const [isModelLoaded, setIsModelLoaded] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [error, setError] = useState(null);
  const [blinkCount, setBlinkCount] = useState(0);
  const faceapiRef = useRef(null);
  const prevEarRef = useRef(null);

  useEffect(() => {
    const init = async () => {
      if (!FACE_RECOGNITION_ENABLED) {
        setError(
          "Face recognition is disabled in this environment. Set REACT_APP_ENABLE_FACE_RECOGNITION=true and add the model files under public/models to enable it."
        );
        return;
      }

      try {
        const faceapi = await loadFaceApiModels();
        faceapiRef.current = faceapi;
        setIsModelLoaded(true);
      } catch (err) {
        console.error("Face model load error:", err);
        setError("Failed to load face detection models.");
      }
    };

    init();
  }, []);


  // Eye Aspect Ratio for blink detection
  const calculateEAR = (landmarks) => {
    const leftEye = landmarks.getLeftEye();
    const rightEye = landmarks.getRightEye();

    const eyeAR = (eye) => {
      const a = Math.hypot(eye[1].x - eye[5].x, eye[1].y - eye[5].y);
      const b = Math.hypot(eye[2].x - eye[4].x, eye[2].y - eye[4].y);
      const c = Math.hypot(eye[0].x - eye[3].x, eye[0].y - eye[3].y);
      return (a + b) / (2.0 * c);
    };

    return (eyeAR(leftEye) + eyeAR(rightEye)) / 2;
  };

  // Detect face and generate embedding from a video element
  const detectFace = useCallback(
    async (videoElement) => {
      if (!faceapiRef.current || !isModelLoaded) {
        throw new Error("Face detection models not loaded yet.");
      }
      setIsProcessing(true);
      setError(null);

      try {
        const faceapi = faceapiRef.current;
        const detection = await faceapi
          .detectSingleFace(videoElement, new faceapi.TinyFaceDetectorOptions({ inputSize: 320 }))
          .withFaceLandmarks()
          .withFaceDescriptor();

        if (!detection) {
          throw new Error("No face detected. Please look directly at the camera.");
        }

        // Blink detection
        const ear = calculateEAR(detection.landmarks);
        if (prevEarRef.current !== null) {
          if (prevEarRef.current > 0.25 && ear < 0.22) {
            setBlinkCount((prev) => prev + 1);
          }
        }
        prevEarRef.current = ear;

        return {
          embedding: Array.from(detection.descriptor),
          box: detection.detection.box,
          landmarks: detection.landmarks,
          ear,
        };
      } catch (err) {
        setError(err.message);
        throw err;
      } finally {
        setIsProcessing(false);
      }
    },
    [isModelLoaded]
  );

  const resetBlinks = useCallback(() => setBlinkCount(0), []);

  return {
    isModelLoaded,
    isProcessing,
    error,
    blinkCount,
    detectFace,
    resetBlinks,
    setError,
  };
};
