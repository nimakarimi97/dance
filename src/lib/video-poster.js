const POSTER_SECONDS = 2.5
const POSTER_WIDTH = 960

export function posterTime(duration) {
  if (!(duration > 0))
    return 0
  return Math.min(POSTER_SECONDS, duration / 2)
}

// Draws one frame into a JPEG blob URL. `crossOrigin` keeps the canvas untainted for credentialed Appwrite views.
export function capturePoster(src) {
  return new Promise((resolve, reject) => {
    const video = document.createElement('video')
    video.muted = true
    video.playsInline = true
    video.preload = 'auto'
    video.crossOrigin = 'use-credentials'

    const finish = () => {
      video.removeAttribute('src')
      video.load()
    }
    video.addEventListener('error', () => {
      finish()
      reject(new Error('Anteprima video non disponibile.'))
    }, { once: true })
    video.addEventListener('loadedmetadata', () => {
      if (!video.videoWidth)
        return reject(new Error('Anteprima video non disponibile.'))
      video.currentTime = posterTime(video.duration)
    }, { once: true })
    video.addEventListener('seeked', async () => {
      try {
        const scale = Math.min(1, POSTER_WIDTH / video.videoWidth)
        const canvas = document.createElement('canvas')
        canvas.width = Math.round(video.videoWidth * scale)
        canvas.height = Math.round(video.videoHeight * scale)
        canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height)
        const blob = await new Promise((done, fail) => canvas.toBlob(
          result => result
            ? done(result)
            : fail(new Error('Anteprima video non disponibile.')),
          'image/jpeg',
          0.85,
        ))
        resolve(URL.createObjectURL(blob))
      } catch (cause) {
        reject(cause)
      } finally {
        finish()
      }
    }, { once: true })
    video.src = src
  })
}
