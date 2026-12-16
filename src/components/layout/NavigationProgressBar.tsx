'use client'

import { useEffect, useRef, useState } from 'react'
import { usePathname, useSearchParams } from 'next/navigation'

/**
 * 画面遷移時の体感待ち時間を軽減するための軽量トッププログレスバー。
 * 内部リンクのクリック直後に即座に表示を開始し、遷移完了時に100%へ到達してフェードアウトする。
 */
export function NavigationProgressBar() {
    const pathname = usePathname()
    const searchParams = useSearchParams()
    const [visible, setVisible] = useState(false)
    const [progress, setProgress] = useState(0)

    const trickleTimerRef = useRef<number | null>(null)
    const finishTimerRef = useRef<number | null>(null)
    const failSafeTimerRef = useRef<number | null>(null)
    const isNavigatingRef = useRef(false)

    const clearTimers = () => {
        if (trickleTimerRef.current !== null) {
            window.clearInterval(trickleTimerRef.current)
            trickleTimerRef.current = null
        }
        if (finishTimerRef.current !== null) {
            window.clearTimeout(finishTimerRef.current)
            finishTimerRef.current = null
        }
        if (failSafeTimerRef.current !== null) {
            window.clearTimeout(failSafeTimerRef.current)
            failSafeTimerRef.current = null
        }
    }

    // 遷移完了時（pathname / searchParams 変化時）にバーを完了状態へ
    useEffect(() => {
        if (!isNavigatingRef.current) return
        isNavigatingRef.current = false
        clearTimers()
        setProgress(100)
        finishTimerRef.current = window.setTimeout(() => {
            setVisible(false)
            setProgress(0)
        }, 180)
    }, [pathname, searchParams])

    // 同一オリジン内の別URLリンククリックを検知して即座にバーを開始
    useEffect(() => {
        const startProgress = () => {
            clearTimers()
            isNavigatingRef.current = true
            setVisible(true)
            setProgress(22)

            // 85%付近まで段階的に進める
            trickleTimerRef.current = window.setInterval(() => {
                setProgress((prev) => {
                    if (prev >= 85) return prev
                    const step = prev < 50 ? 12 : prev < 75 ? 5 : 2
                    return Math.min(85, prev + step)
                })
            }, 180)

            // 万が一遷移がキャンセルされた場合の安全リセット（8秒）
            failSafeTimerRef.current = window.setTimeout(() => {
                isNavigatingRef.current = false
                clearTimers()
                setVisible(false)
                setProgress(0)
            }, 8000)
        }

        const handleClick = (e: MouseEvent) => {
            if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) {
                return
            }

            const target = e.target as HTMLElement | null
            const anchor = target?.closest('a')
            if (!anchor) return

            const rawHref = anchor.getAttribute('href')
            if (!rawHref || rawHref.startsWith('#') || anchor.target === '_blank' || anchor.hasAttribute('download')) {
                return
            }

            let url: URL
            try {
                url = new URL(anchor.href, window.location.href)
            } catch {
                return
            }

            if (url.origin !== window.location.origin) return

            const currentFull = window.location.pathname + window.location.search
            const nextFull = url.pathname + url.search
            if (nextFull === currentFull) return

            startProgress()
        }

        document.addEventListener('click', handleClick, true)
        return () => {
            document.removeEventListener('click', handleClick, true)
            clearTimers()
        }
    }, [])

    if (!visible) return null

    return (
        <div
            aria-hidden="true"
            className="fixed top-0 left-0 right-0 z-[100] h-[2.5px] pointer-events-none bg-transparent"
        >
            <div
                className="h-full bg-gradient-to-r from-sky-400 via-blue-500 to-cyan-400 shadow-[0_0_8px_rgba(14,165,233,0.55)] transition-all duration-150 ease-out"
                style={{ width: `${progress}%` }}
            />
        </div>
    )
}
