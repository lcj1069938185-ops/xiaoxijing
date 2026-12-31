import { useEffect, useRef, useState } from 'react'
import type { Data } from './types'

type Recognition = {
  lang: string
  start: () => void
  stop: () => void
  abort?: () => void
  onresult: (e: { results: { transcript: string }[][] }) => void
  onerror: () => void
  onend: () => void
}
type SpeechWindow = Window & {
  SpeechRecognition?: new () => Recognition
  webkitSpeechRecognition?: new () => Recognition
}
type Session = { cancel: () => void; finish?: () => void }

export function useVoice(config: Data['speech'], hidden: boolean, notify: (s: string) => void) {
  const [voice, setVoice] = useState(() => localStorage.getItem('xiaoqi-voice') !== 'off')
  const enabled = useRef(voice)
  const rate = useRef(Number(localStorage.getItem('xiaoqi-rate')) || 0.96)
  const [phase, phaseTo] = useState<'idle' | 'loading' | 'listening' | 'speaking' | 'recognizing'>(
    'idle',
  )
  const current = useRef<Session | null>(null)
  const last = useRef('')
  function stop() {
    const old = current.current
    current.current = null
    old?.cancel()
    phaseTo('idle')
  }
  useEffect(() => {
    const hide = () => {
      if (document.hidden) stop()
    }
    if (hidden) stop()
    document.addEventListener('visibilitychange', hide)
    return () => {
      document.removeEventListener('visibilitychange', hide)
      stop()
    }
  }, [hidden])

  function say(text: string) {
    last.current = text
    if (!enabled.current || document.hidden || hidden || !text) return
    stop()
    const session: Session = { cancel: () => {} }
    current.current = session
    const live = () => current.current === session
    function finish() {
      if (live()) {
        current.current = null
        phaseTo('idle')
      }
    }
    function browser() {
      if (!live()) return
      if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) {
        finish()
        return notify('这台设备暂时无法朗读，回复会显示在屏幕上。')
      }
      const utter = new SpeechSynthesisUtterance(text)
      utter.lang = 'zh-CN'
      const voices = speechSynthesis.getVoices().filter((v) => /^zh[-_]CN/i.test(v.lang))
      utter.voice =
        voices.find((v) => /晓晓|Xiaoxiao|Tingting|Ting-Ting|自然|Natural/i.test(v.name)) ||
        voices[0] ||
        null
      utter.rate = rate.current
      session.cancel = () => speechSynthesis.cancel()
      utter.onstart = () => {
        if (live()) phaseTo('speaking')
      }
      utter.onend = finish
      utter.onerror = finish
      phaseTo('loading')
      speechSynthesis.speak(utter)
    }
    if (!config.output || text.length > 1200) return browser()
    const controller = new AbortController()
    session.cancel = () => controller.abort()
    phaseTo('loading')
    void fetch('/api/speech', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text }),
      signal: controller.signal,
    })
      .then(async (r) => {
        if (!r.ok) throw Error()
        const blob = await r.blob()
        if (!live()) return
        if (!blob.size) throw Error()
        const src = URL.createObjectURL(blob)
        const audio = new Audio(src)
        audio.playbackRate = rate.current
        const release = () => {
          audio.pause()
          URL.revokeObjectURL(src)
        }
        session.cancel = release
        audio.onended = () => {
          release()
          finish()
        }
        audio.onplaying = () => {
          if (live()) phaseTo('speaking')
        }
        try {
          await audio.play()
        } catch {
          release()
          browser()
        }
      })
      .catch(() => browser())
  }
  function toggle(on: boolean) {
    enabled.current = on
    setVoice(on)
    localStorage.setItem('xiaoqi-voice', on ? 'on' : 'off')
    if (!on) stop()
  }
  function command(text: string) {
    if (/^(再说一遍|重复一遍|没听清|再读一遍)$/.test(text)) {
      const repeat = last.current || '我在呢。'
      toggle(true)
      say(repeat)
      return repeat
    }
    if (/^(别说了|停止朗读|静音|关闭语音播报|先别说话)$/.test(text)) {
      toggle(false)
      return '好，接下来我只用文字回复。'
    }
    if (/^(打开语音播报|开启语音播报|可以说话了)$/.test(text)) {
      toggle(true)
      say('我在呢。')
      return '我在呢。'
    }
    if (
      !/^(?:小栖)?(?:请|以后)?(?:说话?|语速)(?:再)?[快慢](?:一?点|一些)[吧儿]?$|^恢复语速$/.test(
        text,
      )
    )
      return
    const slower = text.includes('慢')
    rate.current =
      text === '恢复语速'
        ? 0.96
        : Math.max(0.65, Math.min(1.35, rate.current + (slower ? -0.12 : 0.12)))
    localStorage.setItem('xiaoqi-rate', String(rate.current))
    const answer =
      text === '恢复语速'
        ? '好，恢复平时的语速了。'
        : slower
          ? '好，我慢一点说。'
          : '好，我说快一点。'
    say(answer)
    return answer
  }

  async function record(heard: (text: string) => void) {
    if (current.current?.finish) {
      current.current.finish()
      return
    }
    stop()
    const session: Session = { cancel: () => {} }
    current.current = session
    const live = () => current.current === session
    function done(text?: string) {
      if (!live()) return
      stop()
      if (text?.trim()) heard(text.trim())
      else notify('没听清。请检查麦克风权限，或用手机键盘语音输入。')
    }
    const w = window as SpeechWindow
    const API = w.SpeechRecognition || w.webkitSpeechRecognition
    if (!config.input) {
      if (!API) {
        stop()
        return notify('请用手机键盘上的麦克风输入，再点发送。')
      }
      try {
        const rec = new API()
        rec.lang = 'zh-CN'
        rec.onresult = (e) => done(e.results[0]?.[0]?.transcript)
        rec.onerror = () => done()
        rec.onend = () => {
          if (live()) stop()
        }
        session.cancel = () => rec.abort?.()
        session.finish = () => rec.stop()
        rec.start()
        phaseTo('listening')
      } catch {
        done()
      }
      return
    }
    phaseTo('listening')
    session.finish = stop
    try {
      const type = ['audio/webm', 'audio/mp4', 'audio/ogg'].find((t) =>
        MediaRecorder.isTypeSupported(t),
      )
      if (!type) throw Error()
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const release = () => stream.getTracks().forEach((track) => track.stop())
      if (!live()) {
        release()
        return
      }
      session.cancel = release
      const recorder = new MediaRecorder(stream, { mimeType: type })
      const parts: Blob[] = []
      recorder.ondataavailable = (e) => {
        if (e.data.size) parts.push(e.data)
      }
      recorder.onerror = () => done()
      const end = () => {
        if (recorder.state === 'recording') recorder.stop()
      }
      const timer = setTimeout(end, 30000)
      session.finish = end
      session.cancel = () => {
        clearTimeout(timer)
        end()
        release()
      }
      recorder.onstop = async () => {
        clearTimeout(timer)
        release()
        if (!live()) return
        phaseTo('recognizing')
        const controller = new AbortController()
        session.cancel = () => controller.abort()
        session.finish = stop
        try {
          const res = await fetch('/api/transcribe', {
            method: 'POST',
            body: new Blob(parts, { type }),
            signal: controller.signal,
          })
          const data = await res.json()
          if (!res.ok) throw Error(data.error)
          done(data.text)
        } catch {
          done()
        }
      }
      recorder.start()
    } catch {
      done()
    }
  }
  return {
    voice,
    say,
    stop,
    record,
    toggle,
    command,
    listening: phase === 'listening',
    recognizing: phase === 'recognizing',
    speaking: phase === 'speaking',
    loading: phase === 'loading',
  }
}
