/**
 * 童伴：反馈媒体在渲染进程里的处理。
 * - 图片：生成 240px 缩略图；发给助手时压到 1280px 以内的 JPEG，控制体积。
 * - 视频：大模型不直接看视频，这里用 <video> + <canvas> 均匀抽 4 帧当作图片发给助手，
 *   原视频仍完整保存在档案里。
 */

export type MediaKind = 'image' | 'video'

export interface PickedMedia {
  id: string
  file: File
  kind: MediaKind
  thumb: string
  /** 视频抽帧 / 压缩后的图片，用于发给助手 */
  frames: Blob[]
}

export const MAX_VIDEO_BYTES = 300 * 1024 * 1024
export const MAX_IMAGE_BYTES = 30 * 1024 * 1024

function canvasToBlob(canvas: HTMLCanvasElement, quality = 0.82): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('图片编码失败'))), 'image/jpeg', quality)
  )
}

function drawScaled(source: CanvasImageSource, width: number, height: number, max: number): HTMLCanvasElement {
  const scale = Math.min(1, max / Math.max(width, height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(width * scale))
  canvas.height = Math.max(1, Math.round(height * scale))
  canvas.getContext('2d')!.drawImage(source, 0, 0, canvas.width, canvas.height)
  return canvas
}

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error(`无法读取图片：${file.name}`))
    img.src = url
  })
}

function seek(video: HTMLVideoElement, time: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const done = () => {
      video.removeEventListener('seeked', done)
      resolve()
    }
    video.addEventListener('seeked', done)
    video.addEventListener('error', () => reject(new Error('视频解码失败')), { once: true })
    video.currentTime = time
  })
}

async function loadVideo(file: File): Promise<HTMLVideoElement> {
  const video = document.createElement('video')
  video.muted = true
  video.preload = 'auto'
  video.playsInline = true
  video.src = URL.createObjectURL(file)
  await new Promise<void>((resolve, reject) => {
    video.onloadeddata = () => resolve()
    video.onerror = () => reject(new Error(`无法读取视频：${file.name}（建议使用 mp4 / mov）`))
  })
  return video
}

export async function prepareMedia(file: File): Promise<PickedMedia> {
  const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
  if (file.type.startsWith('image/')) {
    if (file.size > MAX_IMAGE_BYTES) throw new Error(`图片太大：${file.name}（上限 30 MB）`)
    const img = await loadImage(file)
    const thumb = drawScaled(img, img.naturalWidth, img.naturalHeight, 240).toDataURL('image/jpeg', 0.7)
    const frame = await canvasToBlob(drawScaled(img, img.naturalWidth, img.naturalHeight, 1280))
    URL.revokeObjectURL(img.src)
    return { id, file, kind: 'image', thumb, frames: [frame] }
  }
  if (file.type.startsWith('video/')) {
    if (file.size > MAX_VIDEO_BYTES) throw new Error(`视频太大：${file.name}（上限 300 MB）`)
    const video = await loadVideo(file)
    const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 1
    const frames: Blob[] = []
    let thumb = ''
    for (const ratio of [0.1, 0.35, 0.6, 0.85]) {
      await seek(video, Math.min(duration - 0.05, duration * ratio))
      const canvas = drawScaled(video, video.videoWidth, video.videoHeight, 960)
      if (!thumb) thumb = drawScaled(video, video.videoWidth, video.videoHeight, 240).toDataURL('image/jpeg', 0.7)
      frames.push(await canvasToBlob(canvas, 0.78))
    }
    URL.revokeObjectURL(video.src)
    return { id, file, kind: 'video', thumb, frames }
  }
  throw new Error(`不支持的文件类型：${file.name}（只支持图片和视频）`)
}

export async function fileToBase64(file: Blob): Promise<string> {
  const buffer = new Uint8Array(await file.arrayBuffer())
  let binary = ''
  const chunk = 0x8000
  for (let i = 0; i < buffer.length; i += chunk) {
    binary += String.fromCharCode(...buffer.subarray(i, i + chunk))
  }
  return btoa(binary)
}
