import {
    fetchAndBuildMonthlyGrossProfitReport,
    getPreviousMonthRangeJst,
    parseYearMonthParam,
    writeMonthlyGrossProfitReportToSheet,
    type MonthDateRangeJst,
} from '@/lib/monthly-gross-profit-report'

export const dynamic = 'force-dynamic'

/**
 * Validates the Authorization header against process.env.CRON_SECRET.
 * Rejects execution if CRON_SECRET is unset or the Bearer token does not match.
 */
export function isAuthorizedCronRequest(request: Request): boolean {
    const cronSecret = process.env.CRON_SECRET
    if (!cronSecret || cronSecret.trim().length === 0) {
        return false
    }
    const authHeader = request.headers.get('authorization')
    return authHeader === `Bearer ${cronSecret}`
}

export async function GET(request: Request) {
    if (!isAuthorizedCronRequest(request)) {
        console.error('[MonthlyGrossProfitReport Cron] Unauthorized access attempt rejected.')
        return Response.json(
            { success: false, error: 'Unauthorized' },
            { status: 401 }
        )
    }

    const now = new Date()
    const requestUrl = new URL(request.url)
    const monthParam = requestUrl.searchParams.get('month')

    let monthRange: MonthDateRangeJst
    if (monthParam !== null) {
        const parsed = parseYearMonthParam(monthParam)
        if (!parsed) {
            return Response.json(
                { success: false, error: 'Invalid month parameter. Expected YYYY-MM.' },
                { status: 400 }
            )
        }
        monthRange = parsed
    } else {
        monthRange = getPreviousMonthRangeJst(now)
    }

    console.log(
        `[MonthlyGrossProfitReport Cron] Starting monthly gross profit aggregation for ${monthRange.yearMonth} (${monthRange.monthStartDate} to ${monthRange.monthEndDate} JST)`
    )

    try {
        const report = await fetchAndBuildMonthlyGrossProfitReport(monthRange, now)

        const sheetResult = await writeMonthlyGrossProfitReportToSheet({
            report,
        })

        console.log(
            `[MonthlyGrossProfitReport Cron] Successfully ${sheetResult.action} row ${sheetResult.rowNumber} in "${sheetResult.sheetTitle}" (${sheetResult.spreadsheetId}):`,
            JSON.stringify(report)
        )

        return Response.json({
            success: true,
            action: sheetResult.action,
            rowNumber: sheetResult.rowNumber,
            sheetTitle: sheetResult.sheetTitle,
            spreadsheetId: sheetResult.spreadsheetId,
            report,
        })
    } catch (error: unknown) {
        const errorMessage = error instanceof Error ? error.message : 'Internal Server Error'
        console.error(
            `[MonthlyGrossProfitReport Cron] Failed to generate or export monthly gross profit report for ${monthRange.yearMonth}:`,
            error
        )
        return Response.json(
            {
                success: false,
                error: errorMessage,
            },
            { status: 500 }
        )
    }
}
