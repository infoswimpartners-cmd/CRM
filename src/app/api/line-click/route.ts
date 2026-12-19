import { NextRequest, NextResponse } from 'next/server'
import {
    extractPagePathFromReferer,
    inferAreaFromPagePath,
    inferAreaFromText,
    isAllowedLineTargetUrl,
    recordLineClickLog,
} from '@/lib/line-follow-attribution'

export const dynamic = 'force-dynamic'

function corsHeaders(): Record<string, string> {
    return {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type',
        'Cache-Control': 'no-store',
    }
}

function sanitizeString(value: unknown, maxLength: number): string {
    if (typeof value !== 'string') return ''
    return value.trim().slice(0, maxLength)
}

/**
 * OPTIONS /api/line-click
 * クロスオリジン送信時のプリフライト対応
 */
export async function OPTIONS() {
    return new NextResponse(null, {
        status: 204,
        headers: corsHeaders(),
    })
}

/**
 * POST /api/line-click
 * 公式サイト・各LPに設置した計測スクリプトから LINE リンクのクリック情報を受信し保存する
 *
 * ※ サイト側の既存 GA4 / GTM / Google広告 と二重計上しないよう、ここからは GA4 イベントを送信しない
 * ※ navigator.sendBeacon(Blob type: text/plain) と application/json の両方を受け付ける
 */
export async function POST(request: NextRequest) {
    try {
        const rawBody = await request.text()
        if (!rawBody) {
            return NextResponse.json(
                { ok: false, ignored: true },
                { status: 200, headers: corsHeaders() }
            )
        }

        let parsed: Record<string, unknown> = {}
        try {
            const json = JSON.parse(rawBody)
            if (json && typeof json === 'object' && !Array.isArray(json)) {
                parsed = json as Record<string, unknown>
            }
        } catch {
            return NextResponse.json(
                { ok: false, ignored: true },
                { status: 200, headers: corsHeaders() }
            )
        }

        const targetUrl = sanitizeString(parsed.targetUrl, 500)
        if (!isAllowedLineTargetUrl(targetUrl)) {
            return NextResponse.json(
                { ok: false, ignored: true },
                { status: 200, headers: corsHeaders() }
            )
        }

        const pagePath = sanitizeString(parsed.pagePath, 300)
        const pageUrl = sanitizeString(parsed.pageUrl, 1000)
        const pageTitle = sanitizeString(parsed.pageTitle, 200)
        const ctaType = sanitizeString(parsed.ctaType, 50)
        const ctaPosition = sanitizeString(parsed.ctaPosition, 80)
        const buttonLabel = sanitizeString(parsed.buttonLabel, 100)
        const pageArea = sanitizeString(parsed.pageArea, 80)
        const utmSource = sanitizeString(parsed.utmSource, 120)
        const utmMedium = sanitizeString(parsed.utmMedium, 120)
        const utmCampaign = sanitizeString(parsed.utmCampaign, 120)

        const referer = request.headers.get('referer')?.trim() || null
        const userAgent = request.headers.get('user-agent')?.trim() || null
        const ipCountry = request.headers.get('x-vercel-ip-country')?.trim() || null
        const ipRegion = request.headers.get('x-vercel-ip-country-region')?.trim() || null
        const ipCity = request.headers.get('x-vercel-ip-city')?.trim() || null

        const resolvedPagePath =
            pagePath || extractPagePathFromReferer(pageUrl || referer) || null

        const resolvedPageArea =
            pageArea ||
            inferAreaFromPagePath(resolvedPagePath || pageUrl || referer) ||
            inferAreaFromText(pageTitle) ||
            null

        const resolvedCtaType =
            ctaType ||
            (targetUrl.includes('Va5wa9s')
                ? 'apply'
                : targetUrl.includes('j8yROYE')
                    ? 'inquiry'
                    : null)

        await recordLineClickLog({
            ctaType: resolvedCtaType,
            ctaPosition: ctaPosition || null,
            pagePath: resolvedPagePath,
            pageUrl: pageUrl || referer,
            buttonLabel: buttonLabel || null,
            pageArea: resolvedPageArea,
            ipCountry,
            ipRegion,
            ipCity,
            utmSource: utmSource || null,
            utmMedium: utmMedium || null,
            utmCampaign: utmCampaign || null,
            userAgent,
            metadata: {
                capture_mode: 'beacon_script',
                target_url: targetUrl,
                page_title: pageTitle || null,
                area_source: pageArea
                    ? 'data_attr'
                    : inferAreaFromPagePath(resolvedPagePath || pageUrl || referer)
                        ? 'path'
                        : inferAreaFromText(pageTitle)
                            ? 'title'
                            : null,
            },
        })

        return NextResponse.json(
            { ok: true },
            { status: 200, headers: corsHeaders() }
        )
    } catch (err) {
        console.error('[API /api/line-click] Unexpected error:', err)
        return NextResponse.json(
            { ok: false },
            { status: 200, headers: corsHeaders() }
        )
    }
}
