import type { Gaze } from './Pixel'
// Frames never leave this tab. The detector returns boxes, not identity embeddings.
export async function track(signal: AbortSignal, move: (p: Gaze | null) => void) {
  const stream = await navigator.mediaDevices.getUserMedia({
    video: { width: 320, height: 240, facingMode: 'user' },
    audio: false,
  })
  const video = document.createElement('video')
  let timer = 0
  let detector: import('@mediapipe/tasks-vision').FaceDetector | undefined
  function close() {
    clearTimeout(timer)
    stream.getTracks().forEach((t) => t.stop())
    video.srcObject = null
    detector?.close()
    detector = undefined
    move(null)
  }
  if (signal.aborted) {
    close()
    return
  }
  signal.addEventListener('abort', close, { once: true })
  try {
    video.playsInline = true
    video.muted = true
    video.srcObject = stream
    await video.play()
    const { FilesetResolver, FaceDetector } = await import('@mediapipe/tasks-vision')
    detector = await FaceDetector.createFromOptions(await FilesetResolver.forVisionTasks('/vision'), {
      baseOptions: { modelAssetPath: '/face.tflite' },
      runningMode: 'VIDEO',
      minDetectionConfidence: 0.65,
    })
    if (signal.aborted) {
      close()
      return
    }
    function frame() {
      if (!detector) return
      const b = detector.detectForVideo(video, performance.now()).detections[0]?.boundingBox
      move(
        b
          ? {
              x: Math.round(5 * (0.5 - (b.originX + b.width / 2) / video.videoWidth)),
              y: Math.round(3 * ((b.originY + b.height / 2) / video.videoHeight - 0.5)),
            }
          : null,
      )
      timer = window.setTimeout(frame, 135)
    }
    frame()
  } catch (e) {
    close()
    throw e
  }
}
