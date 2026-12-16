'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { ImagePlus, Loader2, Move, RotateCcw, ZoomIn, ZoomOut } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog'
import {
    AVATAR_OUTPUT_SIZE,
    CROP_AREA_RATIO,
    MAX_AVATAR_ZOOM,
    MIN_AVATAR_ZOOM,
    calculateBaseScale,
    clampCropOffset,
    clampCropZoom,
    renderCroppedAvatarFile,
    zoomAroundCenter,
    type CropOffset,
} from '@/lib/avatar-crop'

interface ProfileImageCropperDialogProps {
    open: boolean
    imageSrc: string | null
    onOpenChange: (open: boolean) => void
    onConfirm: (croppedFile: File) => Promise<void> | void
    onReselectFile?: (file: File) => void
    saving?: boolean
}

interface NaturalSize {
    width: number
    height: number
}

interface PointerPoint {
    x: number
    y: number
}

const DEFAULT_VIEWPORT_SIZE = 280
const ZOOM_STEP = 0.1
const KEYBOARD_PAN_STEP = 8

/**
 * 2点間の距離を計算する（ピンチズーム用）
 */
function getPointerDistance(p1: PointerPoint, p2: PointerPoint): number {
    return Math.hypot(p2.x - p1.x, p2.y - p1.y)
}

/**
 * 2点間の中点を計算する（ピンチ移動用）
 */
function getPointerMidpoint(p1: PointerPoint, p2: PointerPoint): PointerPoint {
    return {
        x: (p1.x + p2.x) / 2,
        y: (p1.y + p2.y) / 2,
    }
}

/**
 * プロフィール写真を丸枠に合わせて拡大・位置調整し、切り抜き保存するダイアログ
 */
export function ProfileImageCropperDialog({
    open,
    imageSrc,
    onOpenChange,
    onConfirm,
    onReselectFile,
    saving = false,
}: ProfileImageCropperDialogProps) {
    const viewportRef = useRef<HTMLDivElement | null>(null)
    const imgRef = useRef<HTMLImageElement | null>(null)
    const reselectInputRef = useRef<HTMLInputElement | null>(null)
    const activePointersRef = useRef<Map<number, PointerPoint>>(new Map())

    const [viewportSize, setViewportSize] = useState(DEFAULT_VIEWPORT_SIZE)
    const [naturalSize, setNaturalSize] = useState<NaturalSize | null>(null)
    const [loadError, setLoadError] = useState(false)
    const [processing, setProcessing] = useState(false)
    const [isDragging, setIsDragging] = useState(false)

    const [zoom, setZoom] = useState(MIN_AVATAR_ZOOM)
    const [offset, setOffset] = useState<CropOffset>({ x: 0, y: 0 })

    // ポインタやホイールの連続イベントで最新の倍率・オフセットを参照するためのRef
    const zoomRef = useRef(zoom)
    const offsetRef = useRef(offset)
    zoomRef.current = zoom
    offsetRef.current = offset

    const cropSize = Math.max(120, Math.round(viewportSize * CROP_AREA_RATIO))
    const isBusy = saving || processing
    const canConfirm = Boolean(imageSrc && naturalSize && !loadError && !isBusy)

    // 画像ソースや開閉状態が変わったら位置・倍率を初期化する
    useEffect(() => {
        if (!open) {
            activePointersRef.current.clear()
            setIsDragging(false)
            return
        }
        setNaturalSize(null)
        setLoadError(false)
        setZoom(MIN_AVATAR_ZOOM)
        setOffset({ x: 0, y: 0 })
        zoomRef.current = MIN_AVATAR_ZOOM
        offsetRef.current = { x: 0, y: 0 }
        activePointersRef.current.clear()
        setIsDragging(false)
    }, [open, imageSrc])

    // ビューポート実測サイズを監視して丸枠直径とプレビュー計算を一致させる
    useEffect(() => {
        if (!open) return
        const el = viewportRef.current
        if (!el) return

        const updateSize = () => {
            const width = Math.round(el.getBoundingClientRect().width)
            if (width > 0) {
                setViewportSize(width)
            }
        }
        updateSize()

        if (typeof ResizeObserver === 'undefined') return
        const observer = new ResizeObserver(updateSize)
        observer.observe(el)
        return () => observer.disconnect()
    }, [open])

    // 拡大率変更時に丸枠中心を保ちながらオフセットもクランプ更新する
    const applyZoom = useCallback(
        (nextZoomValue: number) => {
            const clampedNext = clampCropZoom(nextZoomValue)
            const prevZoom = zoomRef.current
            if (!naturalSize) {
                zoomRef.current = clampedNext
                setZoom(clampedNext)
                return
            }
            const nextOffset = zoomAroundCenter(
                offsetRef.current,
                prevZoom,
                clampedNext,
                naturalSize.width,
                naturalSize.height,
                cropSize
            )
            zoomRef.current = clampedNext
            offsetRef.current = nextOffset
            setZoom(clampedNext)
            setOffset(nextOffset)
        },
        [cropSize, naturalSize]
    )

    // オフセット移動時に丸枠内に空白が出ないようクランプして反映する
    const applyOffsetDelta = useCallback(
        (dx: number, dy: number) => {
            if (!naturalSize) return
            const nextOffset = clampCropOffset(
                {
                    x: offsetRef.current.x + dx,
                    y: offsetRef.current.y + dy,
                },
                naturalSize.width,
                naturalSize.height,
                cropSize,
                zoomRef.current
            )
            offsetRef.current = nextOffset
            setOffset(nextOffset)
        },
        [cropSize, naturalSize]
    )

    // マウスホイールによるズーム操作（ページスクロール抑止のため passive: false で登録）
    useEffect(() => {
        if (!open) return
        const el = viewportRef.current
        if (!el) return

        const handleWheel = (e: WheelEvent) => {
            if (!naturalSize || isBusy) return
            e.preventDefault()
            const deltaZoom = -e.deltaY * 0.0015
            applyZoom(zoomRef.current + deltaZoom)
        }

        el.addEventListener('wheel', handleWheel, { passive: false })
        return () => el.removeEventListener('wheel', handleWheel)
    }, [open, naturalSize, isBusy, applyZoom])

    const handleImageLoad = (e: React.SyntheticEvent<HTMLImageElement>) => {
        const img = e.currentTarget
        if (!img.naturalWidth || !img.naturalHeight) {
            setLoadError(true)
            return
        }
        setNaturalSize({
            width: img.naturalWidth,
            height: img.naturalHeight,
        })
        setLoadError(false)
        setZoom(MIN_AVATAR_ZOOM)
        setOffset({ x: 0, y: 0 })
        zoomRef.current = MIN_AVATAR_ZOOM
        offsetRef.current = { x: 0, y: 0 }
    }

    const handleImageError = () => {
        setNaturalSize(null)
        setLoadError(true)
    }

    const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
        if (!naturalSize || isBusy) return
        try {
            e.currentTarget.setPointerCapture(e.pointerId)
        } catch {
            // 非対応環境ではキャプチャ失敗を無視して続行する
        }
        activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
        setIsDragging(true)
    }

    const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
        if (!naturalSize || isBusy) return
        const pointers = activePointersRef.current
        if (!pointers.has(e.pointerId)) return

        const prevPoints = Array.from(pointers.values())
        const prevSelf = pointers.get(e.pointerId)!
        const nextSelf: PointerPoint = { x: e.clientX, y: e.clientY }

        if (pointers.size === 1) {
            // 1本指またはマウスドラッグによる移動
            pointers.set(e.pointerId, nextSelf)
            applyOffsetDelta(nextSelf.x - prevSelf.x, nextSelf.y - prevSelf.y)
            return
        }

        if (pointers.size === 2 && prevPoints.length === 2) {
            // 2本指ピンチズーム＆中点移動
            const prevDist = getPointerDistance(prevPoints[0], prevPoints[1])
            const prevMid = getPointerMidpoint(prevPoints[0], prevPoints[1])

            pointers.set(e.pointerId, nextSelf)
            const nextPoints = Array.from(pointers.values())
            const nextDist = getPointerDistance(nextPoints[0], nextPoints[1])
            const nextMid = getPointerMidpoint(nextPoints[0], nextPoints[1])

            let nextZoom = zoomRef.current
            let nextOffset = offsetRef.current

            if (prevDist > 0 && nextDist > 0) {
                nextZoom = clampCropZoom(zoomRef.current * (nextDist / prevDist))
                nextOffset = zoomAroundCenter(
                    offsetRef.current,
                    zoomRef.current,
                    nextZoom,
                    naturalSize.width,
                    naturalSize.height,
                    cropSize
                )
            }

            nextOffset = clampCropOffset(
                {
                    x: nextOffset.x + (nextMid.x - prevMid.x),
                    y: nextOffset.y + (nextMid.y - prevMid.y),
                },
                naturalSize.width,
                naturalSize.height,
                cropSize,
                nextZoom
            )

            zoomRef.current = nextZoom
            offsetRef.current = nextOffset
            setZoom(nextZoom)
            setOffset(nextOffset)
        }
    }

    const handlePointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
        activePointersRef.current.delete(e.pointerId)
        if (activePointersRef.current.size === 0) {
            setIsDragging(false)
        }
        try {
            if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                e.currentTarget.releasePointerCapture(e.pointerId)
            }
        } catch {
            // 既に解放済みの場合は無視する
        }
    }

    const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
        if (!naturalSize || isBusy) return
        switch (e.key) {
            case 'ArrowLeft':
                e.preventDefault()
                applyOffsetDelta(-KEYBOARD_PAN_STEP, 0)
                break
            case 'ArrowRight':
                e.preventDefault()
                applyOffsetDelta(KEYBOARD_PAN_STEP, 0)
                break
            case 'ArrowUp':
                e.preventDefault()
                applyOffsetDelta(0, -KEYBOARD_PAN_STEP)
                break
            case 'ArrowDown':
                e.preventDefault()
                applyOffsetDelta(0, KEYBOARD_PAN_STEP)
                break
            case '+':
            case '=':
                e.preventDefault()
                applyZoom(zoomRef.current + ZOOM_STEP)
                break
            case '-':
            case '_':
                e.preventDefault()
                applyZoom(zoomRef.current - ZOOM_STEP)
                break
        }
    }

    const handleReset = () => {
        if (isBusy) return
        zoomRef.current = MIN_AVATAR_ZOOM
        offsetRef.current = { x: 0, y: 0 }
        setZoom(MIN_AVATAR_ZOOM)
        setOffset({ x: 0, y: 0 })
    }

    const handleReselectInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0]
        // 同じファイルを再度選べるように入力値を初期化する
        e.target.value = ''
        if (file && onReselectFile) {
            onReselectFile(file)
        }
    }

    const handleConfirmClick = async () => {
        if (!canConfirm || !imgRef.current) return
        try {
            setProcessing(true)
            const croppedFile = await renderCroppedAvatarFile(imgRef.current, {
                cropSize,
                zoom: zoomRef.current,
                offset: offsetRef.current,
                outputSize: AVATAR_OUTPUT_SIZE,
            })
            await onConfirm(croppedFile)
        } finally {
            setProcessing(false)
        }
    }

    const displayScale = naturalSize
        ? calculateBaseScale(naturalSize.width, naturalSize.height, cropSize) * zoom
        : 1

    return (
        <Dialog
            open={open}
            onOpenChange={(nextOpen) => {
                if (isBusy && !nextOpen) return
                onOpenChange(nextOpen)
            }}
        >
            <DialogContent
                showCloseButton={!isBusy}
                onInteractOutside={(e) => e.preventDefault()}
                onEscapeKeyDown={(e) => {
                    if (isBusy) e.preventDefault()
                }}
                className="w-[calc(100%-1.5rem)] max-w-[440px] max-h-[92dvh] overflow-y-auto overscroll-contain p-4 sm:p-6"
            >
                <DialogHeader className="text-left">
                    <DialogTitle>プロフィール写真の調整</DialogTitle>
                    <DialogDescription className="text-xs sm:text-sm">
                        ドラッグで位置、スライダーやピンチで大きさを丸枠に合わせてください。
                    </DialogDescription>
                </DialogHeader>

                <div className="space-y-4">
                    {/* 丸枠プレビュー＆ドラッグ領域 */}
                    <div
                        ref={viewportRef}
                        tabIndex={0}
                        role="application"
                        aria-label="プロフィール写真の表示位置と拡大率の調整エリア。ドラッグまたは矢印キーで移動できます。"
                        onPointerDown={handlePointerDown}
                        onPointerMove={handlePointerMove}
                        onPointerUp={handlePointerEnd}
                        onPointerCancel={handlePointerEnd}
                        onKeyDown={handleKeyDown}
                        className="relative mx-auto aspect-square w-full max-w-[300px] overflow-hidden rounded-2xl bg-slate-900 touch-none select-none cursor-grab active:cursor-grabbing outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                    >
                        {imageSrc && !loadError && (
                            // トリミング用Canvasにそのまま渡すため素のimg要素を使用する
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                                ref={imgRef}
                                src={imageSrc}
                                alt="調整中のプロフィール写真"
                                draggable={false}
                                onLoad={handleImageLoad}
                                onError={handleImageError}
                                style={{
                                    position: 'absolute',
                                    left: '50%',
                                    top: '50%',
                                    width: naturalSize ? `${naturalSize.width * displayScale}px` : undefined,
                                    height: naturalSize ? `${naturalSize.height * displayScale}px` : undefined,
                                    maxWidth: 'none',
                                    transform: `translate3d(calc(-50% + ${offset.x}px), calc(-50% + ${offset.y}px), 0)`,
                                    opacity: naturalSize ? 1 : 0,
                                }}
                                className="pointer-events-none select-none"
                            />
                        )}

                        {/* 読み込み中スピナー */}
                        {imageSrc && !naturalSize && !loadError && (
                            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-slate-300">
                                <Loader2 className="h-6 w-6 animate-spin" />
                                <span className="text-xs">画像を読み込み中...</span>
                            </div>
                        )}

                        {/* 読み込みエラー表示 */}
                        {loadError && (
                            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 px-4 text-center text-slate-200">
                                <p className="text-xs sm:text-sm font-medium">
                                    画像を読み込めませんでした
                                </p>
                                <p className="text-[11px] text-slate-400">
                                    JPG・PNG・WebPなどの画像ファイルを選び直してください。
                                </p>
                            </div>
                        )}

                        {/* 丸枠マスクと3分割ガイドライン */}
                        {!loadError && (
                            <div
                                style={{ width: `${cropSize}px`, height: `${cropSize}px` }}
                                className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-[0_0_0_9999px_rgba(15,23,42,0.58)] overflow-hidden"
                            >
                                <div
                                    className={`absolute inset-y-0 left-1/3 border-l transition-colors ${
                                        isDragging ? 'border-white/35' : 'border-white/15'
                                    }`}
                                />
                                <div
                                    className={`absolute inset-y-0 left-2/3 border-l transition-colors ${
                                        isDragging ? 'border-white/35' : 'border-white/15'
                                    }`}
                                />
                                <div
                                    className={`absolute inset-x-0 top-1/3 border-t transition-colors ${
                                        isDragging ? 'border-white/35' : 'border-white/15'
                                    }`}
                                />
                                <div
                                    className={`absolute inset-x-0 top-2/3 border-t transition-colors ${
                                        isDragging ? 'border-white/35' : 'border-white/15'
                                    }`}
                                />
                            </div>
                        )}
                    </div>

                    {/* 操作ヒント */}
                    <p className="flex items-center justify-center gap-1.5 text-xs text-muted-foreground text-center">
                        <Move className="h-3.5 w-3.5 shrink-0" />
                        <span>ドラッグして枠内の表示位置を調整</span>
                    </p>

                    {/* ズームスライダー＆補助コントロール */}
                    <div className="space-y-2.5 rounded-xl border bg-slate-50/70 p-3">
                        <div className="flex items-center gap-2">
                            <Button
                                type="button"
                                variant="ghost"
                                size="icon-sm"
                                onClick={() => applyZoom(zoom - ZOOM_STEP)}
                                disabled={!naturalSize || isBusy || zoom <= MIN_AVATAR_ZOOM}
                                aria-label="縮小"
                                className="shrink-0"
                            >
                                <ZoomOut className="h-4 w-4 shrink-0" />
                            </Button>
                            <input
                                type="range"
                                min={MIN_AVATAR_ZOOM}
                                max={MAX_AVATAR_ZOOM}
                                step={0.01}
                                value={zoom}
                                onChange={(e) => applyZoom(parseFloat(e.target.value))}
                                disabled={!naturalSize || isBusy}
                                aria-label="拡大率"
                                className="h-2 flex-1 min-w-0 cursor-pointer accent-blue-600 disabled:cursor-not-allowed disabled:opacity-50"
                            />
                            <Button
                                type="button"
                                variant="ghost"
                                size="icon-sm"
                                onClick={() => applyZoom(zoom + ZOOM_STEP)}
                                disabled={!naturalSize || isBusy || zoom >= MAX_AVATAR_ZOOM}
                                aria-label="拡大"
                                className="shrink-0"
                            >
                                <ZoomIn className="h-4 w-4 shrink-0" />
                            </Button>
                            <span className="w-10 text-right text-xs font-semibold tabular-nums text-slate-700 shrink-0">
                                {zoom.toFixed(1)}x
                            </span>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                            {onReselectFile ? (
                                <>
                                    <input
                                        ref={reselectInputRef}
                                        type="file"
                                        accept="image/*"
                                        className="hidden"
                                        onChange={handleReselectInputChange}
                                        disabled={isBusy}
                                    />
                                    <Button
                                        type="button"
                                        variant="ghost"
                                        size="sm"
                                        onClick={() => reselectInputRef.current?.click()}
                                        disabled={isBusy}
                                        className="h-8 px-2.5 text-xs whitespace-nowrap inline-flex items-center gap-1.5"
                                    >
                                        <ImagePlus className="h-3.5 w-3.5 shrink-0" />
                                        <span>別の写真を選ぶ</span>
                                    </Button>
                                </>
                            ) : (
                                <span />
                            )}

                            <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={handleReset}
                                disabled={!naturalSize || isBusy || (zoom === MIN_AVATAR_ZOOM && offset.x === 0 && offset.y === 0)}
                                className="h-8 px-2.5 text-xs whitespace-nowrap inline-flex items-center gap-1.5"
                            >
                                <RotateCcw className="h-3.5 w-3.5 shrink-0" />
                                <span>位置・拡大をリセット</span>
                            </Button>
                        </div>
                    </div>
                </div>

                <DialogFooter className="grid grid-cols-1 sm:flex sm:flex-row sm:justify-end gap-2 w-full pt-1">
                    <Button
                        type="button"
                        variant="outline"
                        onClick={() => onOpenChange(false)}
                        disabled={isBusy}
                        className="w-full sm:w-auto whitespace-nowrap inline-flex items-center justify-center gap-1.5"
                    >
                        キャンセル
                    </Button>
                    <Button
                        type="button"
                        onClick={handleConfirmClick}
                        disabled={!canConfirm}
                        className="w-full sm:w-auto whitespace-nowrap inline-flex items-center justify-center gap-1.5"
                    >
                        {isBusy && <Loader2 className="h-4 w-4 animate-spin shrink-0" />}
                        <span>{isBusy ? '保存中...' : 'この位置で設定する'}</span>
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    )
}
