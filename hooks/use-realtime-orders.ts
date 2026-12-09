"use client"
import { playAlert } from "@/lib/alert-sound"

import { useState, useEffect, useCallback, useRef } from "react"
import { collection, query, where, onSnapshot, orderBy, Timestamp } from "firebase/firestore"
import { db } from "@/lib/firebase"
import { toast } from "@/hooks/use-toast"
import { ALL_ORDER_STATUSES, isOrderCompleted, isRevenueOrder, isToday, isWithinPastDays } from "@/lib/order-status"
import type { FirestoreOrder } from "@/components/order-popup-panel"

interface UseRealtimeOrdersReturn {
  pendingOrders: FirestoreOrder[]
  acceptedOrders: FirestoreOrder[]
  completedOrders: FirestoreOrder[]
  allOrders: FirestoreOrder[]
  todayOrders: FirestoreOrder[]
  pastOrders: FirestoreOrder[]
  weeklyRevenueOrders: FirestoreOrder[]
  cancelledOrders: FirestoreOrder[]
  lastCancellation: { id: string; orderId: string; reason: string; at: number } | null
  isLoading: boolean
  error: string | null
  activeOrders: FirestoreOrder[]
  pendingOrderForPopup: FirestoreOrder | null
  dismissPopup: () => void
  handleStatusUpdate: (orderId: string, newStatus: string) => void
}

const toDate = (value: unknown) => value instanceof Timestamp ? value.toDate() : value instanceof Date ? value : new Date()
const byOldest = (a: FirestoreOrder, b: FirestoreOrder) => a.createdAt.getTime() - b.createdAt.getTime()

export function useRealtimeOrders(storeId: string | null): UseRealtimeOrdersReturn {
  const [pendingOrders, setPendingOrders] = useState<FirestoreOrder[]>([])
  const [acceptedOrders, setAcceptedOrders] = useState<FirestoreOrder[]>([])
  const [completedOrders, setCompletedOrders] = useState<FirestoreOrder[]>([])
  const [allOrders, setAllOrders] = useState<FirestoreOrder[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [pendingOrderForPopup, setPendingOrderForPopup] = useState<FirestoreOrder | null>(null)
  const [cancelledOrders, setCancelledOrders] = useState<FirestoreOrder[]>([])
  const [lastCancellation, setLastCancellation] = useState<UseRealtimeOrdersReturn["lastCancellation"]>(null)
  const [closingIds, setClosingIds] = useState<Set<string>>(new Set())
  const previousOrdersRef = useRef<Map<string, FirestoreOrder>>(new Map())
  const initializedRef = useRef(false)
  const notifiedCancelRef = useRef<Set<string>>(new Set())
  const orderAudioRef = useRef<HTMLAudioElement | null>(null)

  const handleStatusUpdate = useCallback((orderId: string, newStatus: string) => {
    if (newStatus === "accepted") {
      setPendingOrders((items) => items.filter((item) => item.id !== orderId))
    }
  }, [])

  useEffect(() => {
    if (!storeId) { setPendingOrders([]); setAcceptedOrders([]); setCompletedOrders([]); setAllOrders([]); setCancelledOrders([]); setPendingOrderForPopup(null); setLastCancellation(null); previousOrdersRef.current = new Map(); orderAudioRef.current?.pause(); setIsLoading(false); return }
    setIsLoading(true); setError(null); initializedRef.current = false; notifiedCancelRef.current = new Set()
    const ordersQuery = query(collection(db, "orders"), where("storeId", "==", storeId), where("status", "in", [...ALL_ORDER_STATUSES, "cancelled"]), orderBy("createdAt", "desc"))
    return onSnapshot(ordersQuery, (snapshot) => {
      const orders = snapshot.docs.map((snap) => {
        const data = snap.data()
        return { id: snap.id, orderId: data.orderId || snap.id.slice(-5).toUpperCase(), userName: data.userName || "Customer", destinationAddress: data.destinationAddress || "", items: data.items || [], subtotal: data.subtotal || 0, deliveryFee: data.deliveryFee || 0, total: data.total || 0, status: data.status, storeId: data.storeId, createdAt: toDate(data.createdAt), rejectionReason: data.rejectionReason, autoRejected: data.autoRejected, driverStatus: data.driverStatus, driverSnapshot: data.driverSnapshot, driverId: data.driverId, driverToPickupPolyline: data.driverToPickupPolyline, driver: data.driver } as FirestoreOrder
      })
      const previous = previousOrdersRef.current
      if (initializedRef.current && orders.some((order) => order.driverStatus === "at_store" && previous.get(order.id)?.driverStatus !== "at_store")) {
        playAlert("/sounds/driver.mp3")
      }
      if (initializedRef.current) {
        const expired = orders.find((order) => {
          const previousOrder = previous.get(order.id)
          return previousOrder?.status === "pending" && order.status === "rejected" && order.rejectionReason === "still_closed" && order.autoRejected === true
        })
        if (expired) toast({ title: `Order #${expired.orderId} expired because it wasn't accepted in time` })
        // Any order that is cancelled now and we have not announced yet (works whatever status it had before).
        const cancelled = orders.find((order) => order.status === "cancelled" && !notifiedCancelRef.current.has(order.id))
        if (cancelled) {
          notifiedCancelRef.current.add(cancelled.id)
          playAlert("/sounds/storecancelled.mp3")
          const raw = snapshot.docs.find((snap) => snap.id === cancelled.id)?.data() || {}
          setLastCancellation({ id: cancelled.id, orderId: cancelled.orderId, reason: String(raw.cancellationReason || raw.cancelReason || ""), at: Date.now() })
        }
      }
      orders.forEach((order) => { if (order.status === "cancelled") notifiedCancelRef.current.add(order.id) })
      previousOrdersRef.current = new Map(orders.map((order) => [order.id, order]))
      const activeOrders = orders.filter((order) => order.status !== "cancelled")
      setCancelledOrders(orders.filter((order) => order.status === "cancelled")); setPendingOrders(activeOrders.filter((order) => ["pending", "new"].includes(order.status))); setAcceptedOrders(activeOrders.filter((order) => ["accepted", "preparing", "ready_for_pickup"].includes(order.status) && (!order.driverStatus || ["waiting", "searching", "no_driver_found"].includes(order.driverStatus)))); setCompletedOrders(activeOrders.filter((order) => isOrderCompleted(order.status))); setAllOrders(activeOrders); setIsLoading(false); initializedRef.current = true
    }, (err) => { console.error("Error listening to orders:", err); setError(err.message); setIsLoading(false) })
  }, [storeId])

  useEffect(() => {
    if (typeof window === "undefined") return
    if (pendingOrders.length) {
      const audio = orderAudioRef.current ?? new Audio("/sounds/order.mp3")
      audio.loop = true; orderAudioRef.current = audio; void audio.play().catch(() => {})
    } else if (orderAudioRef.current) { orderAudioRef.current.pause(); orderAudioRef.current.currentTime = 0 }
    return () => { if (!pendingOrders.length) orderAudioRef.current?.pause() }
  }, [pendingOrders.length])

  useEffect(() => {
    // The popup stays on screen until the store taps "Ready for pickup":
    // only pending + accepted/preparing orders belong in it (not ready_for_pickup).
    const tracked = [...pendingOrders, ...acceptedOrders.filter((order) => order.status !== "ready_for_pickup")].sort(byOldest)
    setClosingIds((ids) => {
      const next = new Set([...ids].filter((id) => tracked.some((order) => order.id === id)))
      return next.size === ids.size ? ids : next
    })
    const next = tracked.find((order) => !closingIds.has(order.id)) ?? null
    setPendingOrderForPopup(next)
  }, [pendingOrders, acceptedOrders, closingIds])

  const dismissPopup = useCallback(() => {
    if (!pendingOrderForPopup) return
    setClosingIds((ids) => new Set(ids).add(pendingOrderForPopup.id))
    setTimeout(() => setClosingIds((ids) => { const next = new Set(ids); next.delete(pendingOrderForPopup.id); return next }), 350)
  }, [pendingOrderForPopup])
  const activeOrders = [...pendingOrders.sort(byOldest), ...acceptedOrders.sort(byOldest)]
  return { pendingOrders, acceptedOrders, completedOrders, allOrders, activeOrders, pendingOrderForPopup, dismissPopup, todayOrders: allOrders.filter((o) => isToday(o.createdAt)), pastOrders: allOrders.filter((o) => isOrderCompleted(o.status) && isWithinPastDays(o.createdAt, 90)), weeklyRevenueOrders: allOrders.filter((o) => { const week = new Date(); week.setDate(week.getDate() - 7); return o.createdAt >= week && isRevenueOrder(o.status) }), cancelledOrders, lastCancellation, isLoading, error, handleStatusUpdate }
}

