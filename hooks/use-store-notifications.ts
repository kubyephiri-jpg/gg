"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { collection, doc, onSnapshot, query, updateDoc, where, writeBatch } from "firebase/firestore"
import { db } from "@/lib/firebase"

export interface StoreNotification {
  id: string
  title: string
  body: string
  kind?: string
  read: boolean
  replyAllowed: boolean
  reply?: { text: string; at: number }
  createdAtMs: number
}

/** Messages from Aletwende (platform) for this store. One list feeds the Notifications card, the Settings card and the Settings badge. */
export function useStoreNotifications(uid: string | null) {
  const [items, setItems] = useState<StoreNotification[]>([])
  const [popup, setPopup] = useState<StoreNotification | null>(null)
  const seen = useRef<Set<string> | null>(null)

  useEffect(() => {
    seen.current = null
    setItems([])
    if (!uid) return
    const q = query(collection(db, "notifications"), where("uid", "==", uid), where("app", "==", "store"))
    return onSnapshot(q, (snap) => {
      const list: StoreNotification[] = snap.docs
        .map((d) => {
          const x: any = d.data()
          const ts = x.createdAt?.toMillis ? x.createdAt.toMillis() : Number(x.createdAt) || 0
          return { id: d.id, title: x.title || "Aletwende", body: x.body || "", kind: x.kind, read: x.read === true, replyAllowed: x.replyAllowed === true, reply: x.reply, createdAtMs: ts }
        })
        .sort((a, b) => b.createdAtMs - a.createdAtMs)
      setItems(list)
      const known = seen.current
      const direct = list.filter((n) => n.kind === "direct" && !n.read)
      if (known === null) { if (direct[0]) setPopup(direct[0]) }
      else { const fresh = direct.find((n) => !known.has(n.id)); if (fresh) setPopup(fresh) }
      seen.current = new Set(list.map((n) => n.id))
    }, () => {})
  }, [uid])

  // direct = written to this store only; platform = sent to all stores or a whole category
  const direct = useMemo(() => items.filter((n) => n.kind === "direct"), [items])
  const platform = useMemo(() => items.filter((n) => n.kind !== "direct"), [items])
  const unreadDirect = useMemo(() => direct.filter((n) => !n.read).length, [direct])
  const unreadPlatform = useMemo(() => platform.filter((n) => !n.read).length, [platform])

  const markRead = useCallback(async (which: "direct" | "platform") => {
    const mine = (n: StoreNotification) => (which === "direct" ? n.kind === "direct" : n.kind !== "direct")
    const pending = items.filter((n) => mine(n) && !n.read)
    if (!pending.length) return
    setItems((prev) => prev.map((n) => (mine(n) ? { ...n, read: true } : n)))
    try {
      const batch = writeBatch(db)
      pending.forEach((n) => batch.update(doc(db, "notifications", n.id), { read: true }))
      await batch.commit()
    } catch { /* the live listener corrects us */ }
  }, [items])

  // A store may answer a message only once, and only when Aletwende allowed a reply.
  const sendReply = useCallback(async (id: string, text: string) => {
    await updateDoc(doc(db, "notifications", id), { reply: { text: text.trim(), at: Date.now() }, read: true })
  }, [])

  const markDirectRead = useCallback(() => markRead("direct"), [markRead])
  const markPlatformRead = useCallback(() => markRead("platform"), [markRead])

  return { items, direct, platform, unreadDirect, unreadPlatform, popup, dismissPopup: () => setPopup(null), markDirectRead, markPlatformRead, sendReply }
}
