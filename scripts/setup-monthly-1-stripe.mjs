#!/usr/bin/env node
/**
 * 月1回・60分（¥10,000/月）Stripe定期課金・決済リンクの冪等セットアップスクリプト
 *
 * 使い方:
 *   - テスト環境（デフォルト）: node scripts/setup-monthly-1-stripe.mjs --mode test
 *   - 本番反映（オーナー承認後のみ）: node scripts/setup-monthly-1-stripe.mjs --mode live --confirm-live
 *
 * 安全設計:
 *   - デフォルトは test モード（sk_test_ 必須）。--mode live --confirm-live の両指定なしに本番APIは絶対に叩かない。
 *   - metadata.plan_code を用いた冪等検索により、二重作成を防止する。
 */

import fs from 'node:fs'
import path from 'node:path'
import Stripe from 'stripe'

function parseArgs(argv) {
    const args = { mode: 'test', confirmLive: false, envFile: null }
    for (let i = 0; i < argv.length; i++) {
        const token = argv[i]
        if (token === '--mode' && argv[i + 1]) {
            args.mode = argv[++i]
        } else if (token === '--confirm-live') {
            args.confirmLive = true
        } else if (token === '--env-file' && argv[i + 1]) {
            args.envFile = argv[++i]
        }
    }
    return args
}

function loadEnvFileIfExists(filePath) {
    if (!filePath || !fs.existsSync(filePath)) return {}
    const parsed = {}
    const content = fs.readFileSync(filePath, 'utf8')
    for (const rawLine of content.split(/\r?\n/)) {
        const line = rawLine.trim()
        if (!line || line.startsWith('#') || !line.includes('=')) continue
        const idx = line.indexOf('=')
        const key = line.slice(0, idx).trim()
        const value = line.slice(idx + 1).trim().replace(/^['"]|['"]$/g, '')
        parsed[key] = value
    }
    return parsed
}

function resolveStripeSecretKey(mode, explicitEnvFile) {
    const candidateFiles = [
        explicitEnvFile,
        path.join(process.cwd(), '.env.local'),
    ].filter(Boolean)

    const fileEnv = {}
    for (const f of candidateFiles) {
        Object.assign(fileEnv, loadEnvFileIfExists(f))
    }

    const readKey = (name) => process.env[name] || fileEnv[name] || ''

    if (mode === 'live') {
        const liveKey = readKey('STRIPE_SECRET_KEY_LIVE') || readKey('STRIPE_SECRET_KEY')
        if (!liveKey.startsWith('sk_live_')) {
            throw new Error('本番用Stripeキー（sk_live_）が見つかりません。')
        }
        return liveKey
    }

    const testKey =
        readKey('STRIPE_SECRET_KEY_TEST') ||
        (readKey('STRIPE_SECRET_KEY').startsWith('sk_test_') ? readKey('STRIPE_SECRET_KEY') : '')
    if (!testKey.startsWith('sk_test_')) {
        throw new Error('テスト用Stripeキー（STRIPE_SECRET_KEY_TEST / sk_test_）が見つかりません。')
    }
    return testKey
}

async function ensureProductAndRecurringPrice(stripe, spec) {
    const products = await stripe.products.list({ active: true, limit: 100 })
    let product = products.data.find((p) => p.metadata?.plan_code === spec.planCode)

    if (!product) {
        product = await stripe.products.create({
            name: spec.name,
            description: spec.description,
            type: 'service',
            metadata: {
                plan_code: spec.planCode,
                plan_label: spec.planLabel,
            },
        })
    }

    const prices = await stripe.prices.list({ product: product.id, active: true, limit: 20 })
    let price = prices.data.find(
        (pr) =>
            pr.currency === 'jpy' &&
            pr.unit_amount === spec.unitAmount &&
            pr.recurring?.interval === 'month' &&
            pr.recurring?.interval_count === 1
    )

    if (!price) {
        price = await stripe.prices.create({
            product: product.id,
            unit_amount: spec.unitAmount,
            currency: 'jpy',
            recurring: { interval: 'month', interval_count: 1 },
            nickname: spec.nickname,
            metadata: {
                plan_code: spec.planCode,
                plan_label: spec.planLabel,
            },
        })
    }

    return { product, price }
}

async function ensurePaymentLink(stripe, priceId, planCode) {
    const links = await stripe.paymentLinks.list({ active: true, limit: 100 })
    const existing = links.data.find((l) => l.metadata?.plan_code === planCode)
    if (existing) {
        return existing
    }

    const appUrl = (process.env.NEXT_PUBLIC_APP_URL || 'https://member.swim-partners.com').replace(/\/$/, '')
    return stripe.paymentLinks.create({
        line_items: [{ price: priceId, quantity: 1 }],
        metadata: {
            type: 'membership_enrollment',
            plan_code: planCode,
        },
        subscription_data: {
            metadata: {
                type: 'membership_enrollment',
                plan_code: planCode,
            },
        },
        after_completion: {
            type: 'redirect',
            redirect: {
                url: `${appUrl}/enroll/success?plan=monthly-1`,
            },
        },
    })
}

async function main() {
    const args = parseArgs(process.argv.slice(2))

    if (args.mode !== 'test' && args.mode !== 'live') {
        throw new Error(`不正な --mode 指定です: ${args.mode}（test または live を指定してください）`)
    }
    if (args.mode === 'live' && !args.confirmLive) {
        throw new Error('安全ガード: 本番反映（--mode live）はオーナー承認後に --confirm-live を併用して実行してください。')
    }

    const secretKey = resolveStripeSecretKey(args.mode, args.envFile)
    const stripe = new Stripe(secretKey, {
        apiVersion: '2025-12-15.clover',
        typescript: false,
    })

    const modeSuffix = args.mode === 'test' ? ' [TEST]' : ''

    const normal = await ensureProductAndRecurringPrice(stripe, {
        planCode: 'monthly_1_60',
        planLabel: '月1回・60分 ¥10,000',
        name: `月1回プラン（60分）${modeSuffix}`,
        nickname: `月1回・60分 ¥10,000/月${modeSuffix}`,
        description:
            '月1回・60分の継続プラン（月額10,000円税込・入会金/年会費0円・振替翌月末まで1回・交通費/通常施設利用料込み）。',
        unitAmount: 10000,
    })

    const pair = await ensureProductAndRecurringPrice(stripe, {
        planCode: 'monthly_1_60_pair',
        planLabel: '月1回・60分（ペア） ¥15,000',
        name: `月1回プラン（60分）（ペア）${modeSuffix}`,
        nickname: `月1回・60分（ペア） ¥15,000/月${modeSuffix}`,
        description:
            '月1回・60分の2名同時ペア継続プラン（2人目半額・月額15,000円税込・入会金/年会費0円・振替翌月末まで1回）。',
        unitAmount: 15000,
    })

    const paymentLink = await ensurePaymentLink(stripe, normal.price.id, 'monthly_1_60')

    const summary = {
        mode: args.mode,
        normal: {
            productId: normal.product.id,
            priceId: normal.price.id,
            amount: normal.price.unit_amount,
            interval: normal.price.recurring?.interval,
        },
        pair: {
            productId: pair.product.id,
            priceId: pair.price.id,
            amount: pair.price.unit_amount,
            interval: pair.price.recurring?.interval,
        },
        paymentLink: {
            id: paymentLink.id,
            url: paymentLink.url,
        },
    }

    console.log(JSON.stringify(summary, null, 2))
    console.log('\n--- オーナー承認後のDB紐付けSQL（本番反映用） ---')
    console.log(
        `UPDATE public.membership_types\n` +
            `SET stripe_product_id = '${normal.product.id}',\n` +
            `    stripe_price_id = '${normal.price.id}',\n` +
            `    stripe_pair_product_id = '${pair.product.id}',\n` +
            `    stripe_pair_price_id = '${pair.price.id}'\n` +
            `WHERE name = '月1回プラン（60分）';`
    )
}

main().catch((err) => {
    console.error('[setup-monthly-1-stripe] ERROR:', err.message)
    process.exit(1)
})
