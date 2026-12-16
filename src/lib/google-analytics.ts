import { google } from 'googleapis';

import { AREA_SEO_AUDIT_DATA } from './area-seo-audit';
import { getGoogleCredentials } from './google-credentials';

/**
 * Google サービスアカウント認証クライアントを取得（同期版: 環境変数またはキャッシュ）
 */
export function getGoogleAuthClient(scopes: string[], explicitKey?: string) {
    const serviceAccountJson = explicitKey || process.env.GOOGLE_SERVICE_ACCOUNT_KEY;

    if (!serviceAccountJson) {
        return null;
    }

    try {
        const credentials = JSON.parse(serviceAccountJson);
        const rawKey = credentials.private_key || '';
        const privateKey = rawKey.includes('\\n') ? rawKey.replace(/\\n/g, '\n') : rawKey;
        const auth = new google.auth.JWT({
            email: credentials.client_email,
            key: privateKey,
            scopes,
        });
        return auth;
    } catch (err) {
        console.error('Failed to parse GOOGLE_SERVICE_ACCOUNT_KEY:', err);
        return null;
    }
}

/**
 * Google サービスアカウント認証クライアントを非同期取得（Supabaseフォールバック対応）
 */
export async function getGoogleAuthClientAsync(scopes: string[]) {
    const creds = await getGoogleCredentials();
    return getGoogleAuthClient(scopes, creds.serviceAccountKey);
}

export interface GA4GeoPageItem {
    region: string;
    regionNameJa: string;
    city: string;
    cityNameJa: string;
    pagePath: string;
    pageNameJa: string;
    sessions: number;
    pageviews: number;
}

export interface RegionSummary {
    regionJa: string;
    sessions: number;
    share: string;
    topPages: Array<{ pagePath: string; pageNameJa: string; sessions: number }>;
}

export interface CitySummary {
    cityJa: string;
    regionJa: string;
    sessions: number;
    topPage: { pagePath: string; pageNameJa: string; sessions: number };
}

export interface PageGeoSummary {
    pagePath: string;
    pageNameJa: string;
    totalSessions: number;
    topRegions: Array<{ regionJa: string; sessions: number; share: string }>;
    topCities: Array<{ cityJa: string; sessions: number }>;
}

export interface GA4GeoPageAnalytics {
    items: GA4GeoPageItem[];
    regionDistribution: RegionSummary[];
    topCities: CitySummary[];
    pageGeoBreakdown: PageGeoSummary[];
    totalTrackedSessions: number;
}

export interface GoogleAdsCampaignItem {
    campaignName: string;
    adCost: number; // 広告費用 (円)
    adClicks: number; // クリック数
    adImpressions: number; // 表示回数
    sessions: number; // セッション数
    conversions: number; // GA4コンバージョン数
    ctr: number; // クリック率 (%)
    cpc: number; // 平均クリック単価 (円)
    cpa: number; // 推定獲得単価 (円)
    cvr: number; // 成約率 (%)
}

export interface GoogleAdsKeywordItem {
    keyword: string;
    adCost: number;
    adClicks: number;
    sessions: number;
    conversions: number;
    cpc: number;
    cpa: number;
    cvr: number;
}

export interface GoogleAdsDailyTrend {
    date: string; // YYYY-MM-DD
    formattedDate: string; // MM/DD
    adCost: number;
    adClicks: number;
    adImpressions: number;
    conversions: number;
    sessions: number;
}

export interface GoogleAdsAnalytics {
    linked: boolean;
    totalCost: number; // 累計広告費用 (円)
    totalClicks: number; // 累計クリック数
    totalImpressions: number; // 累計表示回数
    totalSessions: number; // 累計セッション数
    totalConversions: number; // 累計コンバージョン数
    averageCpc: number; // 平均クリック単価 (円)
    averageCpa: number; // 平均獲得単価 (円/CV)
    averageCtr: number; // 平均CTR (%)
    conversionRate: number; // 平均CVR (%)
    campaigns: GoogleAdsCampaignItem[];
    keywords: GoogleAdsKeywordItem[];
    dailyTrends: GoogleAdsDailyTrend[];
}

export interface GA4TrafficSummary {
    totalSessions: number;
    organicSearchSessions: number;
    aiSearchSessions: number; // ChatGPT, Perplexity, Claude, Gemini等からの参照セッション
    mapSessions: number;
    snsSessions: number;
    channelBreakdown: {
        aiSearch: { count: number; share: string };
        organicSearch: { count: number; share: string };
        maps: { count: number; share: string };
        sns: { count: number; share: string };
        other: { count: number; share: string };
    };
    aiSources: Array<{ source: string; sessions: number }>;
    geoPageAnalytics?: GA4GeoPageAnalytics;
    googleAdsAnalytics?: GoogleAdsAnalytics;
}

/**
 * GA4から過去30日間のセッションと流入チャネル（特にAI参照）を取得
 */
export async function fetchGA4Analytics(): Promise<GA4TrafficSummary | null> {
    const creds = await getGoogleCredentials();
    const propertyId = creds.ga4Id || process.env.GA4_PROPERTY_ID;
    if (!propertyId) {
        return null;
    }

    const auth = await getGoogleAuthClientAsync(['https://www.googleapis.com/auth/analytics.readonly']);
    if (!auth) {
        return null;
    }

    try {
        const analyticsData = google.analyticsdata({
            version: 'v1beta',
            auth,
        });

        // 過去30日間のセッション数を参照元 (sessionSource) と メディア (sessionMedium) 別に取得
        const response = await analyticsData.properties.runReport({
            property: `properties/${propertyId}`,
            requestBody: {
                dateRanges: [{ startDate: '30daysAgo', endDate: 'today' }],
                dimensions: [
                    { name: 'sessionDefaultChannelGroup' },
                    { name: 'sessionSource' },
                ],
                metrics: [{ name: 'sessions' }],
            },
        });

        const rows = response.data.rows || [];
        let totalSessions = 0;
        let organicSearchSessions = 0;
        let aiSearchSessions = 0;
        let mapSessions = 0;
        let snsSessions = 0;
        const aiSourcesMap: Record<string, number> = {};

        // AI検索ドメインリスト
        const aiDomains = ['chatgpt.com', 'perplexity.ai', 'claude.ai', 'gemini.google.com', 'copilot.microsoft.com'];

        for (const row of rows) {
            const channel = row.dimensionValues?.[0]?.value || '';
            const source = (row.dimensionValues?.[1]?.value || '').toLowerCase();
            const count = parseInt(row.metricValues?.[0]?.value || '0', 10);

            totalSessions += count;

            // AI参照のチェック
            const isAiSource = aiDomains.some(d => source.includes(d) || source.includes('chatgpt') || source.includes('perplexity') || source.includes('anthropic'));
            if (isAiSource) {
                aiSearchSessions += count;
                aiSourcesMap[source] = (aiSourcesMap[source] || 0) + count;
            } else if (channel.toLowerCase().includes('organic search') || source.includes('google') || source.includes('yahoo')) {
                if (source.includes('maps.google') || source.includes('google-maps')) {
                    mapSessions += count;
                } else {
                    organicSearchSessions += count;
                }
            } else if (channel.toLowerCase().includes('organic social') || source.includes('instagram') || source.includes('line') || source.includes('tiktok') || source.includes('youtube')) {
                snsSessions += count;
            }
        }

        const safeTotal = Math.max(totalSessions, 1);
        const formatShare = (val: number) => `${Math.round((val / safeTotal) * 100)}%`;

        // 地域 ✕ ページ閲覧データ および Google広告パフォーマンス実データの並行取得
        const [geoPageAnalytics, googleAdsAnalytics] = await Promise.all([
            fetchGA4GeoPageAnalytics(),
            fetchGA4GoogleAdsAnalytics(),
        ]);

        return {
            totalSessions,
            organicSearchSessions,
            aiSearchSessions,
            mapSessions,
            snsSessions,
            channelBreakdown: {
                aiSearch: { count: aiSearchSessions, share: formatShare(aiSearchSessions) },
                organicSearch: { count: organicSearchSessions, share: formatShare(organicSearchSessions) },
                maps: { count: mapSessions, share: formatShare(mapSessions) },
                sns: { count: snsSessions, share: formatShare(snsSessions) },
                other: { count: Math.max(0, totalSessions - (aiSearchSessions + organicSearchSessions + mapSessions + snsSessions)), share: formatShare(Math.max(0, totalSessions - (aiSearchSessions + organicSearchSessions + mapSessions + snsSessions))) },
            },
            aiSources: Object.entries(aiSourcesMap).map(([source, sessions]) => ({ source, sessions })),
            geoPageAnalytics: geoPageAnalytics || undefined,
            googleAdsAnalytics: googleAdsAnalytics || undefined,
        };
    } catch (err) {
        console.error('Error fetching GA4 analytics:', err);
        return null;
    }
}

const REGION_JA_MAP: Record<string, string> = {
    'Tokyo': '東京都',
    'Kanagawa': '神奈川県',
    'Chiba': '千葉県',
    'Saitama': '埼玉県',
    'Ibaraki': '茨城県',
    'Tochigi': '栃木県',
    'Gunma': '群馬県',
    'Osaka': '大阪府',
    'Aichi': '愛知県',
    'Fukuoka': '福岡県',
    'Hokkaido': '北海道',
    'Hyogo': '兵庫県',
    'Kyoto': '京都府',
    'Shizuoka': '静岡県',
    'Nara': '奈良県',
    'Shiga': '滋賀県',
    'Miyagi': '宮城県',
    'Hiroshima': '広島県',
};

const CITY_JA_MAP: Record<string, string> = {
    // 東京都23区
    'Chiyoda City': '千代田区',
    'Chuo City': '中央区',
    'Minato City': '港区',
    'Shinjuku City': '新宿区',
    'Bunkyo City': '文京区',
    'Taito City': '台東区',
    'Sumida City': '墨田区',
    'Koto City': '江東区',
    'Shinagawa City': '品川区',
    'Meguro City': '目黒区',
    'Ota City': '大田区',
    'Setagaya City': '世田谷区',
    'Shibuya': '渋谷区',
    'Shibuya City': '渋谷区',
    'Nakano City': '中野区',
    'Suginami City': '杉並区',
    'Toshima City': '豊島区',
    'Kita City': '北区',
    'Arakawa City': '荒川区',
    'Itabashi City': '板橋区',
    'Nerima City': '練馬区',
    'Adachi City': '足立区',
    'Katsushika City': '葛飾区',
    'Edogawa City': '江戸川区',
    // 東京多摩・市部
    'Hachioji': '八王子市',
    'Tachikawa': '立川市',
    'Musashino': '武蔵野市',
    'Mitaka': '三鷹市',
    'Ome': '青梅市',
    'Fuchu': '府中市',
    'Chofu': '調布市',
    'Machida': '町田市',
    'Koganei': '小金井市',
    'Kodaira': '小平市',
    'Hino': '日野市',
    'Kokubunji': '国分寺市',
    'Tama': '多摩市',
    'Hamura': '羽村市',
    'Nishitokyo': '西東京市',
    // 神奈川県
    'Yokohama': '横浜市',
    'Kawasaki': '川崎市',
    'Sagamihara': '相模原市',
    'Yokosuka': '横須賀市',
    'Fujisawa': '藤沢市',
    'Kamakura': '鎌倉市',
    'Chigasaki': '茅ヶ崎市',
    'Yamato': '大和市',
    'Atsugi': '厚木市',
    // 千葉県
    'Chiba': '千葉市',
    'Ichikawa': '市川市',
    'Funabashi': '船橋市',
    'Matsudo': '松戸市',
    'Narashino': '習志野市',
    'Kashiwa': '柏市',
    'Urayasu': '浦安市',
    'Yachiyo': '八千代市',
    'Nagareyama': '流山市',
    'Abiko': '我孫子市',
    // 埼玉県
    'Saitama': 'さいたま市',
    'Kawaguchi': '川口市',
    'Tokorozawa': '所沢市',
    'Koshigaya': '越谷市',
    'Soka': '草加市',
    'Kasukabe': '春日部市',
    'Toda': '戸田市',
    'Wako': '和光市',
    'Asaka': '朝霞市',
    // 大阪府・関西
    'Osaka': '大阪市',
    'Sakai': '堺市',
    'Suita': '吹田市',
    'Toyonaka': '豊中市',
    'Takatsuki': '高槻市',
    'Ikeda': '池田市',
    'Settsu': '摂津市',
    'Ibaraki': '茨木市',
    'Hirakata': '枚方市',
    'Higashiosaka': '東大阪市',
    'Minoh': '箕面市',
    'Moriguchi': '守口市',
    'Neyagawa': '寝屋川市',
    'Kobe': '神戸市',
    'Nishinomiya': '西宮市',
    'Ashiya': '芦屋市',
    'Amagasaki': '尼崎市',
    'Kyoto': '京都市',
    // その他主要都市
    'Nagoya': '名古屋市',
    'Fukuoka': '福岡市',
    '(not set)': 'エリア未特定',
};

const AREA_SLUG_LABEL_MAP = new Map(
    AREA_SEO_AUDIT_DATA.map((item) => [item.slug, item.areaName.split('（')[0]])
);

export function getRegionNameJa(region: string): string {
    return REGION_JA_MAP[region] || region;
}

export function getCityNameJa(city: string): string {
    return CITY_JA_MAP[city] || city;
}

export function getPageNameJa(path: string): string {
    const cleanPath = (path || '/').split('?')[0].trim() || '/';
    const normalized = cleanPath.length > 1 && cleanPath.endsWith('/') ? cleanPath.slice(0, -1) : cleanPath;

    if (normalized === '/' || normalized === '/site') return 'トップページ（公式LP）';
    if (normalized.startsWith('/personal_swim/')) {
        const slug = normalized.replace('/personal_swim/', '').split('/')[0];
        const areaLabel = AREA_SLUG_LABEL_MAP.get(slug);
        if (areaLabel) return `${areaLabel} 個別指導LP`;
        return `地域別LP（${slug}）`;
    }
    if (normalized === '/personal_swim') return '個人レッスン総合LP';
    if (normalized.startsWith('/course-price')) return '料金・コース案内';
    if (normalized.startsWith('/swimmingcoach')) return 'コーチ紹介ページ';
    if (normalized.startsWith('/faq')) return 'よくある質問（FAQ）';
    if (normalized === '/articles' || normalized === '/site/articles') return 'コラム・お役立ち記事一覧';
    if (normalized.startsWith('/articles/')) return `記事：${normalized.replace('/articles/', '')}`;
    if (normalized.startsWith('/voices')) return 'お客様の声・実績';
    if (normalized.startsWith('/corporate')) return '法人・福利厚生案内';
    if (normalized.startsWith('/hiring')) return 'コーチ採用ページ';
    if (normalized.startsWith('/adult/')) return '大人向け専門LP';
    if (normalized.startsWith('/zUHb45xV/swimming_tips_up')) return '進級の早い子ノウハウ記事';
    if (normalized.startsWith('/zUHb45xV/adult-private-swimming')) return '大人向け水泳ノウハウ記事';
    if (normalized.startsWith('/trial')) return '体験レッスン予約フォーム';
    if (normalized.startsWith('/swim-step')) return 'スイムステップ申込フォーム';
    if (normalized.startsWith('/trio')) return 'トリオグループレッスン';
    if (normalized.startsWith('/enroll')) return '入会手続きフォーム';
    return normalized;
}

/**
 * GA4から過去30日間の地域 ✕ 閲覧ページ（Region x City x PagePath）の実測データを取得
 */
export async function fetchGA4GeoPageAnalytics(): Promise<GA4GeoPageAnalytics | null> {
    const creds = await getGoogleCredentials();
    const propertyId = creds.ga4Id || process.env.GA4_PROPERTY_ID;
    if (!propertyId) return null;

    const auth = await getGoogleAuthClientAsync(['https://www.googleapis.com/auth/analytics.readonly']);
    if (!auth) return null;

    try {
        const analyticsData = google.analyticsdata({
            version: 'v1beta',
            auth,
        });

        const response = await analyticsData.properties.runReport({
            property: `properties/${propertyId}`,
            requestBody: {
                dateRanges: [{ startDate: '30daysAgo', endDate: 'today' }],
                dimensions: [
                    { name: 'region' },
                    { name: 'city' },
                    { name: 'pagePath' },
                ],
                metrics: [
                    { name: 'sessions' },
                    { name: 'screenPageViews' },
                ],
                limit: '100',
            },
        });

        const rows = response.data.rows || [];
        const items: GA4GeoPageItem[] = [];
        let totalSessions = 0;

        const regionSessionMap: Record<string, { sessions: number; pageMap: Record<string, number> }> = {};
        const citySessionMap: Record<string, { region: string; sessions: number; pageMap: Record<string, number> }> = {};
        const pageSessionMap: Record<string, { totalSessions: number; regionMap: Record<string, number>; cityMap: Record<string, number> }> = {};

        for (const row of rows) {
            const rawRegion = row.dimensionValues?.[0]?.value || '(not set)';
            const rawCity = row.dimensionValues?.[1]?.value || '(not set)';
            const pagePath = row.dimensionValues?.[2]?.value || '/';
            const sessions = parseInt(row.metricValues?.[0]?.value || '0', 10);
            const pageviews = parseInt(row.metricValues?.[1]?.value || '0', 10);

            if (sessions <= 0) continue;
            totalSessions += sessions;

            const regionNameJa = getRegionNameJa(rawRegion);
            const cityNameJa = getCityNameJa(rawCity);
            const pageNameJa = getPageNameJa(pagePath);

            items.push({
                region: rawRegion,
                regionNameJa,
                city: rawCity,
                cityNameJa,
                pagePath,
                pageNameJa,
                sessions,
                pageviews,
            });

            // 地域別集計
            if (!regionSessionMap[regionNameJa]) {
                regionSessionMap[regionNameJa] = { sessions: 0, pageMap: {} };
            }
            regionSessionMap[regionNameJa].sessions += sessions;
            regionSessionMap[regionNameJa].pageMap[pagePath] = (regionSessionMap[regionNameJa].pageMap[pagePath] || 0) + sessions;

            // 市区町村別集計
            const cityKey = `${cityNameJa} (${regionNameJa})`;
            if (!citySessionMap[cityKey]) {
                citySessionMap[cityKey] = { region: regionNameJa, sessions: 0, pageMap: {} };
            }
            citySessionMap[cityKey].sessions += sessions;
            citySessionMap[cityKey].pageMap[pagePath] = (citySessionMap[cityKey].pageMap[pagePath] || 0) + sessions;

            // ページ別集計
            if (!pageSessionMap[pagePath]) {
                pageSessionMap[pagePath] = { totalSessions: 0, regionMap: {}, cityMap: {} };
            }
            pageSessionMap[pagePath].totalSessions += sessions;
            pageSessionMap[pagePath].regionMap[regionNameJa] = (pageSessionMap[pagePath].regionMap[regionNameJa] || 0) + sessions;
            pageSessionMap[pagePath].cityMap[cityNameJa] = (pageSessionMap[pagePath].cityMap[cityNameJa] || 0) + sessions;
        }

        const safeTotal = Math.max(totalSessions, 1);

        // 1. 都道府県別分布
        const regionDistribution: RegionSummary[] = Object.entries(regionSessionMap)
            .map(([regionJa, data]) => {
                const topPages = Object.entries(data.pageMap)
                    .sort((a, b) => b[1] - a[1])
                    .slice(0, 3)
                    .map(([p, s]) => ({ pagePath: p, pageNameJa: getPageNameJa(p), sessions: s }));

                return {
                    regionJa,
                    sessions: data.sessions,
                    share: `${Math.round((data.sessions / safeTotal) * 100)}%`,
                    topPages,
                };
            })
            .sort((a, b) => b.sessions - a.sessions);

        // 2. 市区町村別トップ
        const topCities: CitySummary[] = Object.entries(citySessionMap)
            .map(([cityKey, data]) => {
                const bestPage = Object.entries(data.pageMap).sort((a, b) => b[1] - a[1])[0] || ['/', 0];
                return {
                    cityJa: cityKey.split(' ')[0],
                    regionJa: data.region,
                    sessions: data.sessions,
                    topPage: { pagePath: bestPage[0], pageNameJa: getPageNameJa(bestPage[0]), sessions: bestPage[1] },
                };
            })
            .sort((a, b) => b.sessions - a.sessions)
            .slice(0, 10);

        // 3. ページ別地域内訳
        const pageGeoBreakdown: PageGeoSummary[] = Object.entries(pageSessionMap)
            .map(([pagePath, data]) => {
                const pageTotal = Math.max(data.totalSessions, 1);
                const topRegions = Object.entries(data.regionMap)
                    .sort((a, b) => b[1] - a[1])
                    .slice(0, 4)
                    .map(([r, s]) => ({ regionJa: r, sessions: s, share: `${Math.round((s / pageTotal) * 100)}%` }));

                const topCitiesList = Object.entries(data.cityMap)
                    .filter(([c]) => c !== 'エリア未特定')
                    .sort((a, b) => b[1] - a[1])
                    .slice(0, 4)
                    .map(([c, s]) => ({ cityJa: c, sessions: s }));

                return {
                    pagePath,
                    pageNameJa: getPageNameJa(pagePath),
                    totalSessions: data.totalSessions,
                    topRegions,
                    topCities: topCitiesList,
                };
            })
            .sort((a, b) => b.totalSessions - a.totalSessions);

        return {
            items,
            regionDistribution,
            topCities,
            pageGeoBreakdown,
            totalTrackedSessions: totalSessions,
        };
    } catch (err) {
        console.error('Error fetching GA4 geo-page analytics:', err);
        return null;
    }
}

/**
 * GA4 Data API経由でリンクされたGoogle広告のパフォーマンスデータ
 * （広告費用、クリック数、表示回数、キャンペーン、キーワード、日別推移）を取得
 */
export async function fetchGA4GoogleAdsAnalytics(): Promise<GoogleAdsAnalytics | null> {
    const creds = await getGoogleCredentials();
    const propertyId = creds.ga4Id || process.env.GA4_PROPERTY_ID || '439617010';
    if (!propertyId) return null;

    const auth = await getGoogleAuthClientAsync(['https://www.googleapis.com/auth/analytics.readonly']);
    if (!auth) return null;

    try {
        const analyticsData = google.analyticsdata({
            version: 'v1beta',
            auth,
        });

        // 1. キャンペーン別実績の取得 (advertiserAdCost, advertiserAdClicks, advertiserAdImpressions, sessions, conversions)
        const campaignReport = await analyticsData.properties.runReport({
            property: `properties/${propertyId}`,
            requestBody: {
                dateRanges: [{ startDate: '30daysAgo', endDate: 'today' }],
                dimensions: [{ name: 'sessionGoogleAdsCampaignName' }],
                metrics: [
                    { name: 'advertiserAdCost' },
                    { name: 'advertiserAdClicks' },
                    { name: 'advertiserAdImpressions' },
                    { name: 'sessions' },
                    { name: 'conversions' },
                ],
            },
        });

        // 2. キーワード別実績の取得
        const keywordReport = await analyticsData.properties.runReport({
            property: `properties/${propertyId}`,
            requestBody: {
                dateRanges: [{ startDate: '30daysAgo', endDate: 'today' }],
                dimensions: [{ name: 'sessionGoogleAdsKeyword' }],
                metrics: [
                    { name: 'advertiserAdCost' },
                    { name: 'advertiserAdClicks' },
                    { name: 'sessions' },
                    { name: 'conversions' },
                ],
                limit: '25',
            },
        });

        // 3. 日別推移の取得
        const dailyReport = await analyticsData.properties.runReport({
            property: `properties/${propertyId}`,
            requestBody: {
                dateRanges: [{ startDate: '30daysAgo', endDate: 'today' }],
                dimensions: [
                    { name: 'date' },
                    { name: 'sessionGoogleAdsCampaignName' },
                ],
                metrics: [
                    { name: 'advertiserAdCost' },
                    { name: 'advertiserAdClicks' },
                    { name: 'advertiserAdImpressions' },
                    { name: 'conversions' },
                    { name: 'sessions' },
                ],
                orderBys: [{ dimension: { dimensionName: 'date' } }],
            },
        });

        const campaignRows = campaignReport.data.rows || [];
        const campaigns: GoogleAdsCampaignItem[] = [];
        let totalCost = 0;
        let totalClicks = 0;
        let totalImpressions = 0;
        let totalSessions = 0;
        let totalConversions = 0;

        for (const row of campaignRows) {
            const rawName = row.dimensionValues?.[0]?.value || '';
            const cost = parseFloat(row.metricValues?.[0]?.value || '0');
            const clicks = parseInt(row.metricValues?.[1]?.value || '0', 10);
            const impressions = parseInt(row.metricValues?.[2]?.value || '0', 10);
            const sessions = parseInt(row.metricValues?.[3]?.value || '0', 10);
            const conversions = parseInt(row.metricValues?.[4]?.value || '0', 10);

            // Google広告経由以外の (not set) 行でコスト・クリックが0のものは除外
            if (rawName === '(not set)' && cost === 0 && clicks === 0) continue;

            totalCost += cost;
            totalClicks += clicks;
            totalImpressions += impressions;
            totalSessions += sessions;
            totalConversions += conversions;

            const ctr = impressions > 0 ? parseFloat(((clicks / impressions) * 100).toFixed(2)) : 0;
            const cpc = clicks > 0 ? Math.round(cost / clicks) : 0;
            const cpa = conversions > 0 ? Math.round(cost / conversions) : 0;
            const cvr = sessions > 0 ? parseFloat(((conversions / sessions) * 100).toFixed(2)) : 0;

            campaigns.push({
                campaignName: rawName === '(not set)' ? '未分類キャンペーン' : rawName,
                adCost: Math.round(cost),
                adClicks: clicks,
                adImpressions: impressions,
                sessions,
                conversions,
                ctr,
                cpc,
                cpa,
                cvr,
            });
        }

        // キーワード別集計
        const keywordRows = keywordReport.data.rows || [];
        const keywords: GoogleAdsKeywordItem[] = [];

        for (const row of keywordRows) {
            const rawKw = row.dimensionValues?.[0]?.value || '';
            const cost = parseFloat(row.metricValues?.[0]?.value || '0');
            const clicks = parseInt(row.metricValues?.[1]?.value || '0', 10);
            const sessions = parseInt(row.metricValues?.[2]?.value || '0', 10);
            const conversions = parseInt(row.metricValues?.[3]?.value || '0', 10);

            if (rawKw === '(not set)' || (cost === 0 && clicks === 0)) continue;

            const cpc = clicks > 0 ? Math.round(cost / clicks) : 0;
            const cpa = conversions > 0 ? Math.round(cost / conversions) : 0;
            const cvr = sessions > 0 ? parseFloat(((conversions / sessions) * 100).toFixed(2)) : 0;

            keywords.push({
                keyword: rawKw,
                adCost: Math.round(cost),
                adClicks: clicks,
                sessions,
                conversions,
                cpc,
                cpa,
                cvr,
            });
        }

        // 広告費順にソート
        keywords.sort((a, b) => b.adCost - a.adCost);

        // 日別推移集計
        const dailyRows = dailyReport.data.rows || [];
        const dailyMap: Record<string, { cost: number; clicks: number; impressions: number; conv: number; sess: number }> = {};

        for (const row of dailyRows) {
            const dateStr = row.dimensionValues?.[0]?.value || '';
            const campName = row.dimensionValues?.[1]?.value || '';
            const cost = parseFloat(row.metricValues?.[0]?.value || '0');
            const clicks = parseInt(row.metricValues?.[1]?.value || '0', 10);
            const impressions = parseInt(row.metricValues?.[2]?.value || '0', 10);
            const conv = parseInt(row.metricValues?.[3]?.value || '0', 10);
            const sess = parseInt(row.metricValues?.[4]?.value || '0', 10);

            if (campName === '(not set)' && cost === 0 && clicks === 0) continue;

            if (!dailyMap[dateStr]) {
                dailyMap[dateStr] = { cost: 0, clicks: 0, impressions: 0, conv: 0, sess: 0 };
            }
            dailyMap[dateStr].cost += cost;
            dailyMap[dateStr].clicks += clicks;
            dailyMap[dateStr].impressions += impressions;
            dailyMap[dateStr].conv += conv;
            dailyMap[dateStr].sess += sess;
        }

        const dailyTrends: GoogleAdsDailyTrend[] = Object.entries(dailyMap)
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([dateRaw, vals]) => {
                const year = dateRaw.substring(0, 4);
                const month = dateRaw.substring(4, 6);
                const day = dateRaw.substring(6, 8);
                const formattedDate = `${month}/${day}`;
                const isoDate = `${year}-${month}-${day}`;

                return {
                    date: isoDate,
                    formattedDate,
                    adCost: Math.round(vals.cost),
                    adClicks: vals.clicks,
                    adImpressions: vals.impressions,
                    conversions: vals.conv,
                    sessions: vals.sess,
                };
            });

        const safeClicks = Math.max(totalClicks, 1);
        const safeImpressions = Math.max(totalImpressions, 1);
        const safeSessions = Math.max(totalSessions, 1);

        return {
            linked: totalClicks > 0 || totalCost > 0,
            totalCost: Math.round(totalCost),
            totalClicks,
            totalImpressions,
            totalSessions,
            totalConversions,
            averageCpc: Math.round(totalCost / safeClicks),
            averageCpa: totalConversions > 0 ? Math.round(totalCost / totalConversions) : 0,
            averageCtr: parseFloat(((totalClicks / safeImpressions) * 100).toFixed(2)),
            conversionRate: parseFloat(((totalConversions / safeSessions) * 100).toFixed(2)),
            campaigns,
            keywords,
            dailyTrends,
        };
    } catch (err) {
        console.error('Error fetching GA4 Google Ads analytics:', err);
        return null;
    }
}

export interface GA4PagePerformanceRow {
    hostName: string;
    pagePath: string;
    sessions: number;
    pageviews: number;
    engagedSessions: number;
    averageSessionDuration: number;
    keyEvents: number;
}

/**
 * GA4から過去N日間のホスト名・ページパス別のセッション・エンゲージメント・キーイベントを取得する
 */
export async function fetchGA4PageConversionAnalytics(
    days = 30
): Promise<GA4PagePerformanceRow[] | null> {
    const creds = await getGoogleCredentials();
    const propertyId = creds.ga4Id || process.env.GA4_PROPERTY_ID;
    if (!propertyId) return null;

    const auth = await getGoogleAuthClientAsync(['https://www.googleapis.com/auth/analytics.readonly']);
    if (!auth) return null;

    const safeDays = Math.min(Math.max(Math.round(days), 1), 365);

    try {
        const analyticsData = google.analyticsdata({
            version: 'v1beta',
            auth,
        });

        const response = await analyticsData.properties.runReport({
            property: `properties/${propertyId}`,
            requestBody: {
                dateRanges: [{ startDate: `${safeDays}daysAgo`, endDate: 'today' }],
                dimensions: [
                    { name: 'hostName' },
                    { name: 'pagePath' },
                ],
                metrics: [
                    { name: 'sessions' },
                    { name: 'screenPageViews' },
                    { name: 'engagedSessions' },
                    { name: 'averageSessionDuration' },
                    { name: 'keyEvents' },
                ],
                orderBys: [{ metric: { metricName: 'sessions' }, desc: true }],
                limit: '250',
            },
        });

        const rows = response.data.rows || [];
        return rows.map((row) => ({
            hostName: row.dimensionValues?.[0]?.value || '',
            pagePath: row.dimensionValues?.[1]?.value || '/',
            sessions: parseInt(row.metricValues?.[0]?.value || '0', 10),
            pageviews: parseInt(row.metricValues?.[1]?.value || '0', 10),
            engagedSessions: parseInt(row.metricValues?.[2]?.value || '0', 10),
            averageSessionDuration: parseFloat(row.metricValues?.[3]?.value || '0'),
            keyEvents: parseInt(row.metricValues?.[4]?.value || '0', 10),
        }));
    } catch (err) {
        console.error('Error fetching GA4 page conversion analytics:', err);
        return null;
    }
}

export interface GA4CityAnalyticsRow {
    region: string;
    regionJa: string;
    city: string;
    cityJa: string;
    sessions: number;
    engagedSessions: number;
    pageviews: number;
    keyEvents: number;
}

/**
 * GA4から過去N日間の都道府県・市区町村別の詳細セッション・キーイベント（最大250件）を取得する
 */
export async function fetchGA4DetailedCityAnalytics(
    days = 30
): Promise<GA4CityAnalyticsRow[] | null> {
    const creds = await getGoogleCredentials();
    const propertyId = creds.ga4Id || process.env.GA4_PROPERTY_ID;
    if (!propertyId) return null;

    const auth = await getGoogleAuthClientAsync(['https://www.googleapis.com/auth/analytics.readonly']);
    if (!auth) return null;

    const safeDays = Math.min(Math.max(Math.round(days), 1), 365);

    try {
        const analyticsData = google.analyticsdata({
            version: 'v1beta',
            auth,
        });

        const response = await analyticsData.properties.runReport({
            property: `properties/${propertyId}`,
            requestBody: {
                dateRanges: [{ startDate: `${safeDays}daysAgo`, endDate: 'today' }],
                dimensions: [
                    { name: 'region' },
                    { name: 'city' },
                ],
                metrics: [
                    { name: 'sessions' },
                    { name: 'engagedSessions' },
                    { name: 'screenPageViews' },
                    { name: 'keyEvents' },
                ],
                orderBys: [{ metric: { metricName: 'sessions' }, desc: true }],
                limit: '250',
            },
        });

        const rows = response.data.rows || [];
        return rows.map((row) => {
            const rawRegion = row.dimensionValues?.[0]?.value || '(not set)';
            const rawCity = row.dimensionValues?.[1]?.value || '(not set)';
            return {
                region: rawRegion,
                regionJa: getRegionNameJa(rawRegion),
                city: rawCity,
                cityJa: getCityNameJa(rawCity),
                sessions: parseInt(row.metricValues?.[0]?.value || '0', 10),
                engagedSessions: parseInt(row.metricValues?.[1]?.value || '0', 10),
                pageviews: parseInt(row.metricValues?.[2]?.value || '0', 10),
                keyEvents: parseInt(row.metricValues?.[3]?.value || '0', 10),
            };
        });
    } catch (err) {
        console.error('Error fetching GA4 detailed city analytics:', err);
        return null;
    }
}

