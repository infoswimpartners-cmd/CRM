// プロフィール写真の丸枠トリミング計算およびCanvas切り抜きユーティリティ

/** 最小拡大倍率 */
export const MIN_AVATAR_ZOOM = 1

/** 最大拡大倍率 */
export const MAX_AVATAR_ZOOM = 3

/** 出力する正方形アバター画像のサイズ（px） */
export const AVATAR_OUTPUT_SIZE = 512

/** 正方形ビューポートに対する丸枠直径の比率 */
export const CROP_AREA_RATIO = 0.82

/** 選択可能な元画像の最大ファイルサイズ（20MB） */
export const MAX_AVATAR_SOURCE_BYTES = 20 * 1024 * 1024

/** トリミングビューポート中心からの画像オフセット量（px） */
export interface CropOffset {
    x: number
    y: number
}

/** 元画像から切り抜く正方形領域の座標とサイズ（元画像px単位） */
export interface SourceCropRect {
    sx: number
    sy: number
    sSize: number
}

/**
 * アップロード元画像ファイルの形式・サイズを検証する
 * 問題がある場合は日本語のエラーメッセージを返し、問題なければ null を返す
 */
export function validateAvatarSourceFile(file: File): string | null {
    if (!file.type || !file.type.startsWith('image/')) {
        return '画像ファイル（JPG・PNG・WebPなど）を選択してください'
    }
    if (file.size > MAX_AVATAR_SOURCE_BYTES) {
        return '画像サイズが大きすぎます（20MB以下の画像を選択してください）'
    }
    return null
}

/**
 * 短辺が丸枠直径（cropSize）にちょうど収まる基準倍率を計算する
 */
export function calculateBaseScale(
    naturalWidth: number,
    naturalHeight: number,
    cropSize: number
): number {
    if (
        !Number.isFinite(naturalWidth) ||
        !Number.isFinite(naturalHeight) ||
        !Number.isFinite(cropSize) ||
        naturalWidth <= 0 ||
        naturalHeight <= 0 ||
        cropSize <= 0
    ) {
        return 1
    }
    return cropSize / Math.min(naturalWidth, naturalHeight)
}

/**
 * 拡大倍率を許容範囲 [MIN_AVATAR_ZOOM, MAX_AVATAR_ZOOM] に制限する
 */
export function clampCropZoom(zoom: number): number {
    if (!Number.isFinite(zoom)) {
        return MIN_AVATAR_ZOOM
    }
    return Math.min(MAX_AVATAR_ZOOM, Math.max(MIN_AVATAR_ZOOM, zoom))
}

/**
 * 丸枠内に空白が生じない範囲へ画像オフセット量を制限する
 */
export function clampCropOffset(
    offset: CropOffset,
    naturalWidth: number,
    naturalHeight: number,
    cropSize: number,
    zoom: number
): CropOffset {
    if (
        !Number.isFinite(naturalWidth) ||
        !Number.isFinite(naturalHeight) ||
        !Number.isFinite(cropSize) ||
        naturalWidth <= 0 ||
        naturalHeight <= 0 ||
        cropSize <= 0
    ) {
        return { x: 0, y: 0 }
    }

    const clampedZoom = clampCropZoom(zoom)
    const displayScale = calculateBaseScale(naturalWidth, naturalHeight, cropSize) * clampedZoom

    // 表示上の画像サイズと丸枠直径の差の半分が最大移動可能距離
    const maxOffsetX = Math.max(0, (naturalWidth * displayScale - cropSize) / 2)
    const maxOffsetY = Math.max(0, (naturalHeight * displayScale - cropSize) / 2)

    const safeX = Number.isFinite(offset.x) ? offset.x : 0
    const safeY = Number.isFinite(offset.y) ? offset.y : 0

    return {
        x: Math.min(maxOffsetX, Math.max(-maxOffsetX, safeX)),
        y: Math.min(maxOffsetY, Math.max(-maxOffsetY, safeY)),
    }
}

/**
 * 現在の丸枠中心にある画像上の点を維持したまま拡大率を変更した際のオフセットを算出する
 */
export function zoomAroundCenter(
    currentOffset: CropOffset,
    oldZoom: number,
    newZoom: number,
    naturalWidth: number,
    naturalHeight: number,
    cropSize: number
): CropOffset {
    const clampedOld = clampCropZoom(oldZoom)
    const clampedNew = clampCropZoom(newZoom)
    const ratio = clampedNew / clampedOld

    return clampCropOffset(
        {
            x: (Number.isFinite(currentOffset.x) ? currentOffset.x : 0) * ratio,
            y: (Number.isFinite(currentOffset.y) ? currentOffset.y : 0) * ratio,
        },
        naturalWidth,
        naturalHeight,
        cropSize,
        clampedNew
    )
}

/**
 * 表示倍率・オフセット量から、元画像上の切り抜き正方形領域（sx, sy, sSize）を計算する
 */
export function calculateSourceCropRect(
    naturalWidth: number,
    naturalHeight: number,
    cropSize: number,
    zoom: number,
    offset: CropOffset
): SourceCropRect {
    if (
        !Number.isFinite(naturalWidth) ||
        !Number.isFinite(naturalHeight) ||
        !Number.isFinite(cropSize) ||
        naturalWidth <= 0 ||
        naturalHeight <= 0 ||
        cropSize <= 0
    ) {
        return { sx: 0, sy: 0, sSize: 0 }
    }

    const clampedZoom = clampCropZoom(zoom)
    const clampedOffset = clampCropOffset(offset, naturalWidth, naturalHeight, cropSize, clampedZoom)
    const displayScale = calculateBaseScale(naturalWidth, naturalHeight, cropSize) * clampedZoom

    const sSize = Math.min(naturalWidth, naturalHeight, cropSize / displayScale)
    const rawSx = naturalWidth / 2 - (cropSize / 2 + clampedOffset.x) / displayScale
    const rawSy = naturalHeight / 2 - (cropSize / 2 + clampedOffset.y) / displayScale

    // 浮動小数誤差による境界はみ出しを防ぐため [0, natural - sSize] にクランプ
    const sx = Math.max(0, Math.min(naturalWidth - sSize, rawSx))
    const sy = Math.max(0, Math.min(naturalHeight - sSize, rawSy))

    return { sx, sy, sSize }
}

/**
 * 指定された丸枠切り抜きパラメータに従ってオフスクリーンCanvasへ描画し、JPEG File を生成する
 */
export async function renderCroppedAvatarFile(
    image: HTMLImageElement,
    params: {
        cropSize: number
        zoom: number
        offset: CropOffset
        outputSize?: number
        fileName?: string
    }
): Promise<File> {
    const outputSize = params.outputSize ?? AVATAR_OUTPUT_SIZE
    const { sx, sy, sSize } = calculateSourceCropRect(
        image.naturalWidth,
        image.naturalHeight,
        params.cropSize,
        params.zoom,
        params.offset
    )

    if (sSize <= 0) {
        throw new Error('画像の読み込みが完了していません')
    }

    const canvas = document.createElement('canvas')
    canvas.width = outputSize
    canvas.height = outputSize

    const ctx = canvas.getContext('2d')
    if (!ctx) {
        throw new Error('画像の切り抜き用Canvasを初期化できませんでした')
    }

    // 透過PNGなどをJPEGへ書き出す際に黒背景になるのを防ぐため白で塗りつぶす
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, outputSize, outputSize)

    ctx.imageSmoothingEnabled = true
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(image, sx, sy, sSize, sSize, 0, 0, outputSize, outputSize)

    const blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(
            (result) => {
                if (!result) {
                    reject(new Error('切り抜き画像の生成に失敗しました'))
                    return
                }
                resolve(result)
            },
            'image/jpeg',
            0.9
        )
    })

    return new File([blob], params.fileName ?? 'avatar.jpg', { type: 'image/jpeg' })
}
