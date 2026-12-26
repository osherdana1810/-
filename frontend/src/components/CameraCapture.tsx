import { useEffect, useRef, useState } from "react";

/** Live camera preview (webcam or phone camera). Calls onCapture with a JPEG File. */
export default function CameraCapture({ onCapture, onCancel }: { onCapture: (file: File) => void; onCancel: () => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let stream: MediaStream | null = null;
    let cancelled = false;
    if (!navigator.mediaDevices?.getUserMedia) {
      setError("הדפדפן לא תומך בצילום מהמצלמה. בחרו קובץ במקום.");
      return;
    }
    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false })
      .then((s) => {
        if (cancelled) {
          s.getTracks().forEach((t) => t.stop());
          return;
        }
        stream = s;
        if (videoRef.current) {
          videoRef.current.srcObject = s;
          void videoRef.current.play();
        }
        setReady(true);
      })
      .catch(() => setError("אין גישה למצלמה. אשרו את ההרשאה בדפדפן או בחרו קובץ במקום."));
    return () => {
      cancelled = true;
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  function capture() {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return;
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext("2d")?.drawImage(video, 0, 0);
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          setError("הצילום נכשל. נסו שוב.");
          return;
        }
        onCapture(new File([blob], "scan.jpg", { type: "image/jpeg" }));
      },
      "image/jpeg",
      0.9,
    );
  }

  return (
    <div className="camera stack">
      {error ? (
        <div className="alert" role="alert">{error}</div>
      ) : (
        <video ref={videoRef} playsInline muted aria-label="תצוגה חיה מהמצלמה" className="camera-video" />
      )}
      <div className="row">
        <button className="btn primary" onClick={capture} disabled={!ready}>צילום</button>
        <button className="btn" onClick={onCancel}>ביטול</button>
      </div>
    </div>
  );
}
