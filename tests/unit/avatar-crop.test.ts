import assert from 'node:assert/strict'
import {
    MAX_AVATAR_SOURCE_BYTES,
    MAX_AVATAR_ZOOM,
    MIN_AVATAR_ZOOM,
    calculateBaseScale,
    calculateSourceCropRect,
    clampCropOffset,
    clampCropZoom,
    validateAvatarSourceFile,
    zoomAroundCenter,
} from '../../src/lib/avatar-crop'

function approxEqual(actual: number, expected: number, epsilon = 1e-6, message?: string) {
    assert.ok(
        Math.abs(actual - expected) <= epsilon,
        `${message ?? '値が近似一致すること'}: actual=${actual}, expected=${expected}`
    )
}

function runTests() {
    // 1. 基準倍率（calculateBaseScale）の検証
    approxEqual(calculateBaseScale(1600, 900, 200), 200 / 900, 1e-9, '横長画像は短辺基準でスケールされること')
    approxEqual(calculateBaseScale(900, 1600, 200), 200 / 900, 1e-9, '縦長画像は短辺基準でスケールされること')
    approxEqual(calculateBaseScale(800, 800, 200), 0.25, 1e-9, '正方形画像の基準倍率')
    assert.equal(calculateBaseScale(0, 800, 200), 1, '不正な幅では安全値1を返すこと')

    // 2. ズーム範囲制限（clampCropZoom）の検証
    assert.equal(clampCropZoom(0.5), MIN_AVATAR_ZOOM)
    assert.equal(clampCropZoom(1.75), 1.75)
    assert.equal(clampCropZoom(5.0), MAX_AVATAR_ZOOM)
    assert.equal(clampCropZoom(Number.NaN), MIN_AVATAR_ZOOM)

    // 3. オフセット制限（clampCropOffset）の検証
    // 横長 1600x900、丸枠 180px、1.0倍 → 表示幅 320px・表示高さ 180px → X方向のみ ±70px 移動可能
    const landscapeClamped = clampCropOffset({ x: 200, y: 50 }, 1600, 900, 180, 1)
    approxEqual(landscapeClamped.x, 70, 1e-6, '横長1倍ではXが最大オフセットに制限されること')
    approxEqual(landscapeClamped.y, 0, 1e-6, '横長1倍ではYが0に固定されること')

    // 縦長 900x1600、丸枠 180px、1.0倍 → 表示幅 180px・表示高さ 320px → Y方向のみ ±70px 移動可能
    const portraitClamped = clampCropOffset({ x: -30, y: -120 }, 900, 1600, 180, 1)
    approxEqual(portraitClamped.x, 0, 1e-6, '縦長1倍ではXが0に固定されること')
    approxEqual(portraitClamped.y, -70, 1e-6, '縦長1倍ではYが最大オフセットに制限されること')

    // 拡大時（2.0倍）は横長でも縦方向に動かせる
    const zoomedLandscapeClamped = clampCropOffset({ x: 50, y: 50 }, 1600, 900, 180, 2)
    approxEqual(zoomedLandscapeClamped.x, 50)
    approxEqual(zoomedLandscapeClamped.y, 50)

    // 4. zoomAroundCenter：丸枠中心の元画像座標がズーム前後で維持されること
    const cropSize = 200
    const natW = 1600
    const natH = 1200
    const oldZoom = 1.5
    const newZoom = 2.4
    const oldOffset = { x: 25, y: -15 }
    const newOffset = zoomAroundCenter(oldOffset, oldZoom, newZoom, natW, natH, cropSize)

    const oldRect = calculateSourceCropRect(natW, natH, cropSize, oldZoom, oldOffset)
    const newRect = calculateSourceCropRect(natW, natH, cropSize, newZoom, newOffset)
    const oldCenterX = oldRect.sx + oldRect.sSize / 2
    const oldCenterY = oldRect.sy + oldRect.sSize / 2
    const newCenterX = newRect.sx + newRect.sSize / 2
    const newCenterY = newRect.sy + newRect.sSize / 2
    approxEqual(newCenterX, oldCenterX, 1e-4, 'ズーム前後で丸枠中心のX座標が維持されること')
    approxEqual(newCenterY, oldCenterY, 1e-4, 'ズーム前後で丸枠中心のY座標が維持されること')

    // 5. calculateSourceCropRect の境界保証
    const squareRect = calculateSourceCropRect(800, 800, 200, 1, { x: 0, y: 0 })
    approxEqual(squareRect.sx, 0)
    approxEqual(squareRect.sy, 0)
    approxEqual(squareRect.sSize, 800)

    // 横長（1600x900）を右へ最大ドラッグ → 画像左端（sx = 0）が切り抜かれる
    const rightDragRect = calculateSourceCropRect(1600, 900, 180, 1, { x: 999, y: 0 })
    approxEqual(rightDragRect.sx, 0)
    approxEqual(rightDragRect.sy, 0)
    approxEqual(rightDragRect.sSize, 900)

    // 横長（1600x900）を左へ最大ドラッグ → 画像右端（sx + sSize = 1600）が切り抜かれる
    const leftDragRect = calculateSourceCropRect(1600, 900, 180, 1, { x: -999, y: 0 })
    approxEqual(leftDragRect.sx, 700)
    approxEqual(leftDragRect.sy, 0)
    approxEqual(leftDragRect.sSize, 900)

    // ランダムに近い組み合わせで画像境界をはみ出さないことを確認
    for (const [w, h] of [
        [1920, 1080],
        [1080, 1920],
        [500, 500],
    ]) {
        for (const z of [1, 1.35, 2, 3]) {
            for (const ox of [-500, -40, 0, 40, 500]) {
                for (const oy of [-500, -40, 0, 40, 500]) {
                    const rect = calculateSourceCropRect(w, h, 240, z, { x: ox, y: oy })
                    assert.ok(rect.sx >= 0, 'sx >= 0')
                    assert.ok(rect.sy >= 0, 'sy >= 0')
                    assert.ok(rect.sx + rect.sSize <= w + 1e-6, 'sx + sSize <= width')
                    assert.ok(rect.sy + rect.sSize <= h + 1e-6, 'sy + sSize <= height')
                    assert.ok(rect.sSize > 0, 'sSize > 0')
                }
            }
        }
    }

    // 6. validateAvatarSourceFile の検証
    const validFile = { type: 'image/jpeg', size: 1024 * 1024 } as File
    assert.equal(validateAvatarSourceFile(validFile), null)

    const nonImageFile = { type: 'application/pdf', size: 1024 } as File
    assert.ok(validateAvatarSourceFile(nonImageFile)?.includes('画像ファイル'))

    const oversizedFile = { type: 'image/png', size: MAX_AVATAR_SOURCE_BYTES + 1 } as File
    assert.ok(validateAvatarSourceFile(oversizedFile)?.includes('20MB'))

    console.log('avatar-crop unit tests: ALL PASSED')
}

runTests()
