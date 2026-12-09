import type { IAgoraRTCClient, IMicrophoneAudioTrack } from "agora-rtc-sdk-ng"

export async function joinChannel(credentials: { appId: string; token: string; channel: string; uid: string }, onRemoteAudio: (user: unknown) => void) {
  const { default: AgoraRTC } = await import("agora-rtc-sdk-ng")
  let client: IAgoraRTCClient | null = null
  let microphone: IMicrophoneAudioTrack | null = null
  let published = false
  let onVisible: (() => void) | null = null
  const createMic = async () => {
    try { return await AgoraRTC.createMicrophoneAudioTrack() }
    catch (first) {
      // The WebView can need a moment after Android grants the permission: try once more.
      await new Promise((r) => setTimeout(r, 800))
      try { return await AgoraRTC.createMicrophoneAudioTrack() } catch (second) { console.warn("Microphone unavailable", first, second); return null }
    }
  }
  try {
    const c = AgoraRTC.createClient({ mode: "rtc", codec: "vp8" })
    client = c
    const playRemote = (user: any) => {
      try { const t = user?.audioTrack; if (!t) return; t.setVolume?.(100); Promise.resolve(t.play()).catch(() => undefined) } catch { /* ending */ }
    }
    const playAll = () => c.remoteUsers.forEach(playRemote)
    // If the WebView blocked audio until a tap, start it on the next touch.
    ;(AgoraRTC as any).onAutoplayFailed = () => {
      const resume = () => { playAll(); window.removeEventListener("touchstart", resume); window.removeEventListener("click", resume) }
      window.addEventListener("touchstart", resume, { once: true })
      window.addEventListener("click", resume, { once: true })
    }
    c.on("user-published", async (user, mediaType) => {
      try { await c.subscribe(user, mediaType) } catch (e) { console.warn("subscribe failed", e); return }
      if (mediaType === "audio") { playRemote(user); setTimeout(() => playRemote(user), 1000); onRemoteAudio(user) }
    })
    const refreshMic = async () => {
      try {
        if (!microphone || !published) return
        const raw = microphone.getMediaStreamTrack()
        if (raw.readyState === "ended" || raw.muted) {
          const old = microphone
          await c.unpublish([old]).catch(() => undefined)
          old.close()
          microphone = await AgoraRTC.createMicrophoneAudioTrack()
          await c.publish([microphone])
        }
      } catch (e) { console.warn("mic refresh failed", e) }
    }
    onVisible = () => { if (document.visibilityState === "visible") { void refreshMic(); playAll() } }
    document.addEventListener("visibilitychange", onVisible)
    // Get the microphone BEFORE joining so the very first audio is already flowing.
    microphone = await createMic()
    await c.join(credentials.appId, credentials.channel, credentials.token, credentials.uid)
    if (microphone) { await c.publish([microphone]); published = true }
    for (const u of c.remoteUsers) { if (u.hasAudio) { try { await c.subscribe(u, "audio"); playRemote(u) } catch { /* next event retries */ } } }
    setTimeout(() => { void refreshMic(); playAll() }, 1500)
    setTimeout(() => { void refreshMic(); playAll() }, 4000)
    return {
      leave: async () => { if (onVisible) document.removeEventListener("visibilitychange", onVisible); microphone?.close(); await client?.leave() },
      setMuted: async (muted: boolean) => microphone?.setEnabled(!muted),
    }
  } catch (error) {
    if (onVisible) document.removeEventListener("visibilitychange", onVisible)
    microphone?.close(); await client?.leave().catch(() => undefined); throw error
  }
}
