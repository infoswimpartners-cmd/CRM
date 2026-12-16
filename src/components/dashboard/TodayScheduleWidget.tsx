import { createClient } from "@/lib/supabase/server";
import { TodayScheduleList } from "./TodayScheduleList";

/** JST（UTC+9h）基準で当日の開始・終了UTC時刻と日付表示ラベルを算出する */
function getJstTodayRange() {
    const jstOffsetMs = 9 * 60 * 60 * 1000;
    const nowJst = new Date(Date.now() + jstOffsetMs);
    const year = nowJst.getUTCFullYear();
    const month = nowJst.getUTCMonth();
    const day = nowJst.getUTCDate();

    const todayStartUtc = new Date(Date.UTC(year, month, day, 0, 0, 0, 0) - jstOffsetMs);
    const tomorrowStartUtc = new Date(todayStartUtc.getTime() + 24 * 60 * 60 * 1000);

    const todayLabel = new Intl.DateTimeFormat('ja-JP', {
        timeZone: 'Asia/Tokyo',
        month: 'numeric',
        day: 'numeric',
        weekday: 'short',
    }).format(todayStartUtc);

    return {
        startIso: todayStartUtc.toISOString(),
        endIso: tomorrowStartUtc.toISOString(),
        todayLabel,
    };
}

export async function TodayScheduleWidget({ coachId }: { coachId: string }) {
    const supabase = await createClient();
    const { startIso, endIso, todayLabel } = getJstTodayRange();

    const { data: schedules } = await supabase
        .from('lesson_schedules')
        .select(`
            id,
            start_time,
            end_time,
            location,
            lesson_master_id,
            is_reported,
            attendance_type,
            students ( id, full_name, second_student_name ),
            lesson_masters ( name, is_trial )
        `)
        .eq('coach_id', coachId)
        .not('student_id', 'is', null)
        .gte('start_time', startIso)
        .lt('start_time', endIso)
        .order('start_time', { ascending: true });

    return <TodayScheduleList schedules={schedules || []} todayLabel={todayLabel} />;
}
