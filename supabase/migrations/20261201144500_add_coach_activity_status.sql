-- コーチの稼働ステータス管理用カラムを profiles テーブルに追加
ALTER TABLE profiles
ADD COLUMN IF NOT EXISTS activity_status text NOT NULL DEFAULT 'active'
CHECK (activity_status IN ('active', 'inactive'));

COMMENT ON COLUMN profiles.activity_status IS 'コーチの稼働ステータス: active (稼働中) / inactive (非稼働・休止中)';
