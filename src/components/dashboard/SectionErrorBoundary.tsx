'use client'

import React from 'react'
import { AlertTriangle, RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'

interface SectionErrorBoundaryProps {
    children: React.ReactNode
    sectionTitle?: string
}

interface SectionErrorBoundaryState {
    hasError: boolean
}

/**
 * ダッシュボード各セクション用の軽量エラーバウンダリ。
 * 1セクションの取得・描画エラーで画面全体が落ちるのを防ぎ、再読み込み導線を提供する。
 */
export class SectionErrorBoundary extends React.Component<
    SectionErrorBoundaryProps,
    SectionErrorBoundaryState
> {
    constructor(props: SectionErrorBoundaryProps) {
        super(props)
        this.state = { hasError: false }
    }

    static getDerivedStateFromError(): SectionErrorBoundaryState {
        return { hasError: true }
    }

    componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
        console.error(
            `[SectionErrorBoundary] ${this.props.sectionTitle || 'セクション'} の読み込みに失敗しました:`,
            error,
            errorInfo
        )
    }

    handleReload = () => {
        this.setState({ hasError: false })
        if (typeof window !== 'undefined') {
            window.location.reload()
        }
    }

    render() {
        if (this.state.hasError) {
            return (
                <div
                    role="alert"
                    className="bg-white rounded-2xl md:rounded-3xl p-4 sm:p-5 border border-rose-200/80 shadow-[0_2px_12px_rgba(0,0,0,0.03)] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                    <div className="flex items-start sm:items-center gap-3 min-w-0 flex-1">
                        <div className="w-10 h-10 rounded-xl bg-rose-50 text-rose-600 ring-1 ring-rose-100 flex items-center justify-center shrink-0">
                            <AlertTriangle className="w-5 h-5" aria-hidden="true" />
                        </div>
                        <div className="min-w-0 flex-1">
                            <p className="text-sm font-bold text-slate-900">
                                {this.props.sectionTitle
                                    ? `${this.props.sectionTitle}を一時的に読み込めませんでした`
                                    : '一時的に読み込めませんでした'}
                            </p>
                            <p className="text-xs text-slate-500 mt-0.5">
                                通信状況をご確認のうえ、再読み込みしてください。
                            </p>
                        </div>
                    </div>
                    <Button
                        type="button"
                        variant="outline"
                        onClick={this.handleReload}
                        className="w-full sm:w-auto min-h-[44px] px-4 rounded-xl border-slate-200 text-slate-700 hover:bg-slate-50 text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
                    >
                        <RefreshCw className="w-3.5 h-3.5 mr-1.5 shrink-0" aria-hidden="true" />
                        再読み込み
                    </Button>
                </div>
            )
        }

        return this.props.children
    }
}
