import type { Metadata } from 'next';
import Link from 'next/link';
import { SITE_CONFIG } from '@/lib/site/site-data';

export const metadata: Metadata = {
    title: 'プライバシーポリシー',
    description: 'Swim Partners（スイムパートナーズ）における個人情報の取り扱い方針についてのご案内です。',
    alternates: {
        canonical: `${SITE_CONFIG.siteUrl}/privacy`,
    },
};

export default function PublicPrivacyPage() {
    return (
        <div className="bg-white/50">
            <div className="max-w-3xl mx-auto px-4 sm:px-6 py-14 sm:py-20 space-y-8">
                <div className="space-y-2 border-b border-[#D6EAF2] pb-5">
                    <p className="text-xs font-bold tracking-[0.2em] text-[#0E4D64] uppercase">PRIVACY POLICY</p>
                    <h1 className="text-2xl sm:text-3xl font-bold text-[#2D3748]">
                        プライバシーポリシー
                    </h1>
                </div>

                <div className="rounded-2xl border border-[#D6EAF2] bg-white/94 p-6 sm:p-8 space-y-6 text-[15px] text-[#475569] leading-[1.85]">
                    <p>
                        SWIM PARTNERS（代表：{SITE_CONFIG.representativeName}、以下「当方」といいます）は、お客様に安心して水泳レッスンをご利用いただくため、個人情報の保護に関する法律（個人情報保護法）その他関係法令を遵守し、以下の方針に基づき適切に個人情報を取り扱います。
                    </p>

                    <section className="space-y-1.5">
                        <h2 className="text-base font-bold text-[#2D3748]">1. 取得する個人情報・未成年者のお申し込み</h2>
                        <p>
                            当方は、体験レッスンのお申し込み、入会手続き、採用応募、法人お問い合わせ等に際して、氏名・フリガナ・生年月日・性別・メールアドレス・電話番号・ご希望エリアおよびプール情報・泳力や目標・LINEアカウント識別子等を取得いたします。未成年者によるご利用にあたっては、親権者等の法定代理人の同意を得た上でお申し込みいただくものとします。
                        </p>
                    </section>

                    <section className="space-y-1.5">
                        <h2 className="text-base font-bold text-[#2D3748]">2. 利用目的</h2>
                        <ul className="list-disc pl-5 space-y-1">
                            <li>体験レッスンおよび継続レッスンの日程調整、担当コーチの手配・連絡</li>
                            <li>レッスンの安全管理および指導記録・アドバイス（撮影可能なプールをオプション利用された場合の動画データを含む）の共有</li>
                            <li>受講料・入会手続き等に関するご請求・決済処理（クレジットカード決済システム）</li>
                            <li>公式LINE・メール等によるご予約確認、リマインド、重要なお知らせの送付</li>
                            <li>採用選考、法人・学校向け導入相談、変更・解約手続きへの対応</li>
                        </ul>
                    </section>

                    <section className="space-y-1.5">
                        <h2 className="text-base font-bold text-[#2D3748]">3. 外部サービスとの連携・外国にあるクラウド事業者の利用</h2>
                        <p>
                            当方は、決済処理のため Stripe、メッセージ連絡のため LINE 公式アカウント、スケジュール管理のため Google カレンダー、アクセス解析のため Google Analytics、ならびにサービス提供基盤として Supabase・Vercel 等の外部クラウドサービス（外国にある事業者が提供・保管するサーバを含む）を利用しております。これら外部サービス事業者は各自のプライバシーポリシーおよびセキュリティ基準に基づき適切にデータを管理しています。法令に基づく場合を除き、ご本人の同意なく第三者へ個人情報を提供いたしません。
                        </p>
                    </section>

                    <section className="space-y-1.5">
                        <h2 className="text-base font-bold text-[#2D3748]">4. Cookie・アクセス解析ツールの利用</h2>
                        <p>
                            当ウェブサイトでは、サービス品質向上や利用状況の把握のために Cookie および Google Analytics（GA4）等のアクセス解析ツールを使用する場合があります。Cookie による情報収集を希望されない場合は、ご利用のブラウザ設定または Google アナリティクス オプトアウト アドオン等により無効化（オプトアウト）が可能です。
                        </p>
                    </section>

                    <section className="space-y-1.5">
                        <h2 className="text-base font-bold text-[#2D3748]">5. 安全管理措置および開示・訂正等のお問い合わせ窓口</h2>
                        <p>
                            取得した個人情報はアクセス制限および通信の暗号化等により適切に管理いたします。保有個人データ（または第三者提供記録）の開示・訂正・利用停止・削除等のご請求は、{SITE_CONFIG.email} までご連絡ください。ご本人様（または法定代理人様）であることを確認の上、法令に従い遅滞なく対応いたします。
                        </p>
                    </section>
                </div>

                <div className="flex flex-wrap items-center gap-3 text-xs sm:text-sm font-bold">
                    <Link
                        href="/terms"
                        className="px-4 py-2 rounded-full bg-white/94 border border-[#D6EAF2] hover:border-[#0E4D64] text-[#0E4D64] transition-colors"
                    >
                        利用規約
                    </Link>
                    <Link
                        href="/legal/tokushoho"
                        className="px-4 py-2 rounded-full bg-white/94 border border-[#D6EAF2] hover:border-[#0E4D64] text-[#0E4D64] transition-colors"
                    >
                        特定商取引法に基づく表記
                    </Link>
                </div>
            </div>
        </div>
    );
}
