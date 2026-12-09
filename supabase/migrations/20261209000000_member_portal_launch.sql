-- =============================================================================
-- 会員マイページ刷新（Member Portal Launch）用マイグレーション
-- 既存テーブルを破壊しない ADD COLUMN IF NOT EXISTS + スキルマスタ新設・シード・インデックス
-- =============================================================================

-- 1. profiles（担当コーチの肩書き・紹介文）
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS coach_title text,
  ADD COLUMN IF NOT EXISTS coach_bio text;

COMMENT ON COLUMN public.profiles.coach_title IS '会員マイページ表示用のコーチ肩書き';
COMMENT ON COLUMN public.profiles.coach_bio IS '会員マイページ表示用のコーチ紹介文';

-- 2. students（現在の進級レベル Lv.1〜20）
ALTER TABLE public.students
  ADD COLUMN IF NOT EXISTS current_level integer NOT NULL DEFAULT 1 CHECK (current_level BETWEEN 1 AND 20);

COMMENT ON COLUMN public.students.current_level IS '生徒の現在到達スキルレベル（1〜20）';

-- 3. lessons（3行レッスンカルテ構造化フィールド・クリアレベル）
ALTER TABLE public.lessons
  ADD COLUMN IF NOT EXISTS achieved_today text,
  ADD COLUMN IF NOT EXISTS next_goal text,
  ADD COLUMN IF NOT EXISTS praise_point text,
  ADD COLUMN IF NOT EXISTS achieved_level integer CHECK (achieved_level BETWEEN 1 AND 20);

COMMENT ON COLUMN public.lessons.achieved_today IS '今日できたこと（3行カルテ1行目）';
COMMENT ON COLUMN public.lessons.next_goal IS '次回の目標（3行カルテ2行目）';
COMMENT ON COLUMN public.lessons.praise_point IS '褒めポイント（3行カルテ3行目）';
COMMENT ON COLUMN public.lessons.achieved_level IS '当該レッスンで達成・確認したレベル（任意）';

-- 4. lesson_media（20260223000000 未適用環境向け安全作成 + フォーム動画タイトル・Before/After/経過タグ・サムネイルURL追加）
CREATE TABLE IF NOT EXISTS public.lesson_media (
  id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  lesson_id uuid REFERENCES public.lessons(id) ON DELETE CASCADE NOT NULL,
  coach_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  media_type text NOT NULL CHECK (media_type IN ('video', 'image', 'youtube')),
  storage_path text,
  youtube_video_id text,
  display_order integer DEFAULT 0,
  caption text,
  file_size_mb decimal(8, 2)
);

ALTER TABLE public.lesson_media ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'lesson_media'
      AND policyname = 'Students can view media for their lessons'
  ) THEN
    CREATE POLICY "Students can view media for their lessons"
      ON public.lesson_media
      FOR SELECT
      USING (
        EXISTS (
          SELECT 1 FROM public.lessons l
          JOIN public.students s ON s.id = l.student_id
          WHERE l.id = lesson_media.lesson_id
            AND (s.auth_user_id = (SELECT auth.uid()) OR s.line_user_id = (SELECT auth.uid())::text)
        )
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'lesson_media'
      AND policyname = 'Coaches can insert media for their lessons'
  ) THEN
    CREATE POLICY "Coaches can insert media for their lessons"
      ON public.lesson_media
      FOR INSERT
      WITH CHECK (
        EXISTS (
          SELECT 1 FROM public.lessons l
          WHERE l.id = lesson_media.lesson_id
            AND l.coach_id = (SELECT auth.uid())
        )
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'lesson_media'
      AND policyname = 'Coaches can update media for their lessons'
  ) THEN
    CREATE POLICY "Coaches can update media for their lessons"
      ON public.lesson_media
      FOR UPDATE
      USING (
        coach_id = (SELECT auth.uid())
        OR EXISTS (
          SELECT 1 FROM public.profiles p
          WHERE p.id = (SELECT auth.uid()) AND p.role = 'admin'
        )
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'lesson_media'
      AND policyname = 'Coaches can delete media for their lessons'
  ) THEN
    CREATE POLICY "Coaches can delete media for their lessons"
      ON public.lesson_media
      FOR DELETE
      USING (
        coach_id = (SELECT auth.uid())
        OR EXISTS (
          SELECT 1 FROM public.profiles p
          WHERE p.id = (SELECT auth.uid()) AND p.role = 'admin'
        )
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'lesson_media'
      AND policyname = 'Admins can manage all lesson media'
  ) THEN
    CREATE POLICY "Admins can manage all lesson media"
      ON public.lesson_media
      FOR ALL
      USING (
        EXISTS (
          SELECT 1 FROM public.profiles p
          WHERE p.id = (SELECT auth.uid()) AND p.role = 'admin'
        )
      );
  END IF;
END $$;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.lesson_media TO authenticated;

ALTER TABLE public.lesson_media
  ADD COLUMN IF NOT EXISTS title text,
  ADD COLUMN IF NOT EXISTS tag text DEFAULT 'progress' CHECK (tag IN ('before', 'after', 'progress')),
  ADD COLUMN IF NOT EXISTS thumbnail_url text;

COMMENT ON COLUMN public.lesson_media.title IS 'フォーム動画・写真の表示タイトル';
COMMENT ON COLUMN public.lesson_media.tag IS '動画分類タグ（before / after / progress）';
COMMENT ON COLUMN public.lesson_media.thumbnail_url IS 'カスタムサムネイルURL';

-- 5. public.swim_skills（Lv.1〜20 水泳スキル解説マスタ）
CREATE TABLE IF NOT EXISTS public.swim_skills (
  level integer PRIMARY KEY CHECK (level BETWEEN 1 AND 20),
  category text NOT NULL,
  title text NOT NULL,
  why_important text NOT NULL,
  goal_connection text NOT NULL,
  check_points text[] NOT NULL
);

COMMENT ON TABLE public.swim_skills IS 'スイムパートナーズ 20段階水泳スキル解説マスタ';

-- RLS有効化
ALTER TABLE public.swim_skills ENABLE ROW LEVEL SECURITY;

-- RLSポリシー（認証済みユーザーは閲覧可、管理者は管理可）
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'swim_skills'
      AND policyname = 'Authenticated users can view swim_skills'
  ) THEN
    CREATE POLICY "Authenticated users can view swim_skills"
      ON public.swim_skills
      FOR SELECT
      TO authenticated
      USING (true);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'swim_skills'
      AND policyname = 'Admins can manage swim_skills'
  ) THEN
    CREATE POLICY "Admins can manage swim_skills"
      ON public.swim_skills
      FOR ALL
      TO authenticated
      USING (
        EXISTS (
          SELECT 1 FROM public.profiles
          WHERE profiles.id = (SELECT auth.uid())
            AND profiles.role = 'admin'
        )
      )
      WITH CHECK (
        EXISTS (
          SELECT 1 FROM public.profiles
          WHERE profiles.id = (SELECT auth.uid())
            AND profiles.role = 'admin'
        )
      );
  END IF;
END $$;

GRANT SELECT ON public.swim_skills TO authenticated;

-- 6. Lv.1〜20 シード投入（冪等upsert）
INSERT INTO public.swim_skills (level, category, title, why_important, goal_connection, check_points)
VALUES
  (
    1,
    '水慣れ',
    'プールへの入水と水しぶきに慣れる',
    '水を怖がらずに「プールは安全で楽しい場所」と感じることが、すべての泳法習得の出発点になります。まずは自分のペースで水に触れ、顔や体に水がかかる感覚に心身を慣らしていきます。',
    '水への恐怖心が取り除かれることで、学校水泳の授業でも緊張せず落ち着いて指示を聞けるようになり、次の顔つけ練習へスムーズに進めます。',
    ARRAY[
      'コーチと一緒に落ち着いてプールへ入水できる',
      '手や足でバシャバシャと水しぶきを立てて遊べる',
      '肩まで水に浸かり、水に押される感覚を受け入れられる'
    ]
  ),
  (
    2,
    '水慣れ',
    '口元・頬への水つけとブクブク（口からの息吐き）',
    '水中で息を止めるのではなく「口や鼻から息を吐き出す」感覚を覚えることで、水を飲んでしまう不安が減り、呼吸への抵抗感がなくなります。',
    '水中で安定して息を吐く習慣は、クロールの横向き呼吸や平泳ぎの息継ぎなど、すべての泳ぎにおける呼吸リズムの土台になります。',
    ARRAY[
      '手のひらにすくった水で顔を洗う動作ができる',
      '口元や頬を水面につけて、ブクブクと連続して息を吐ける',
      '顔に水がかかっても慌てて拭わずにいられる'
    ]
  ),
  (
    3,
    '水慣れ',
    '顔つけ・水中開眼（3秒〜5秒）',
    'おでこまでしっかり水につけ、水中で目を開けることで「水の中でも周りがよく見える」という安心感が生まれ、姿勢を崩さず前を向けるようになります。',
    '水中での視界と方向感覚が安定することで、壁を蹴って真っすぐ進む「けのび」や、25m完泳に向けたコース取りが正確になります。',
    ARRAY[
      '顎からおでこまで顔全体を3秒〜5秒ほど水につけられる',
      '水中で目を開けて、コーチの手や水底を確認できる',
      '顔を上げたあとも落ち着いて呼吸を整えられる'
    ]
  ),
  (
    4,
    '水慣れ',
    'ボビング（リズミカルな呼吸と水中ジャンプ）',
    '「水上で吸って、水中で吐く」という水泳特有の呼吸切り替えを、上下のジャンプ動作と連動させて体に覚えさせます。足がつかない深さへの恐怖も和らぎます。',
    '連続した呼吸リズムが身につくことで、学校水泳の安全指導や、長い距離を息継ぎしながら泳ぎ切る持久力の基礎が整います。',
    ARRAY[
      '頭までしっかり潜り、水中で息を「ブクブク」と吐き切れる',
      '水面に出た瞬間に口から自然に息を吸い直せる',
      '5回以上リズムを崩さずに連続で潜って上がってこれる'
    ]
  ),
  (
    5,
    '呼吸・姿勢',
    'くらげ浮き・だるま浮き（脱力して浮く感覚）',
    '人間は息を吸って力を抜けば自然と水に浮きます。力んで手足をばたつかせるのではなく、水の浮力に体を預ける感覚を体感することが上達の近道です。',
    '無駄な力みが抜けることで、少ない体力で楽に長く進めるようになり、万が一の際にも落ち着いて浮いて待てる安全スキルにも繋がります。',
    ARRAY[
      '膝を抱えただるまの姿勢、または手足を垂らした姿勢で3秒以上浮ける',
      '首や肩に過度な力を入れず、頭を水中に預けられる',
      '浮いた状態から自分で足を底につけて立ち上がれる'
    ]
  ),
  (
    6,
    '呼吸・姿勢',
    'けのび（ストリームライン・壁蹴り姿勢）',
    '頭の後ろで腕をまっすぐ組み、指先からつま先まで一直線にする「ストリームライン」は、水の抵抗を最小限に抑える水泳の基本姿勢です。',
    'きれいなけのび姿勢ができると、ひと蹴りでぐんと前に進む快感を味わえ、25m完泳時に後半までスピードとフォームを保てるようになります。',
    ARRAY[
      '耳の後ろで両腕を挟み、背中から足先まで一直線に伸ばせる',
      '壁を両足でしっかり蹴り、3m〜5mほど滑らかに進める',
      'あごを引き、視線を真下に向けて頭が上がらないように保てる'
    ]
  ),
  (
    7,
    '呼吸・姿勢',
    'ビート板キック（7m〜12.5m）',
    'ビート板で上半身を安定させながら、膝を曲げすぎず股関節から大きくしなやかに足を動かす正しいバタ足の基礎を作ります。',
    '推進力を生む下半身のキックが安定することで、腕を回し始めたときに体が沈みにくくなり、クロール習得が格段に早まります。',
    ARRAY[
      '太ももの付け根から足を動かし、水面を軽く叩くキックができる',
      '膝が曲がりすぎたり自転車こぎにならず、足首を柔らかく保てる',
      '顔を上げた姿勢・つけた姿勢のどちらでも7m〜12.5m進み切れる'
    ]
  ),
  (
    8,
    '呼吸・姿勢',
    'ノーブレ・けのびキック（顔をつけたまま12.5m）',
    'ビート板を使わずにストリームラインを組んだままキックで進むことで、上半身のバランスと下半身のキックを一体化させます。',
    '腕を動かさなくても真っすぐ浮いて進める姿勢が完成するため、学校水泳の検定基準となる12.5m・25mクロールへの準備が整います。',
    ARRAY[
      'ストリームラインを保ったまま、息を少しずつ吐きながらキックできる',
      'お尻や足が沈まず、水面近くで水平姿勢をキープできる',
      '途中で立ち止まらずに12.5mを真っすぐ泳ぎ切れる'
    ]
  ),
  (
    9,
    'クロール',
    '板なしキック＆片手クロール（基本のキャッチ動作）',
    '両腕を交互に回す前に、片手ずつ水をしっかり捉えて後ろへ押し出す「キャッチ・プル」の軌道と、体の軸を保つ感覚を養います。',
    '腕が水を空振りせず確実に前に進む感覚が掴めることで、少ないストローク数で楽に25mを進むきれいなクロールに繋がります。',
    ARRAY[
      '前に伸ばした手が下がらず、体の中心線を保ったまま片腕を回せる',
      '指先を閉じすぎず自然な形で水を後ろへ押せる',
      'リカバリー（腕を前に戻す動き）で肘を軽く持ち上げられる'
    ]
  ),
  (
    10,
    'クロール',
    'ローリングと横向き呼吸（息継ぎの基本動作）',
    'クロールで最もつまずきやすいのが息継ぎです。顔を正面に上げてしまうとお尻が沈むため、体ごと横に傾ける「ローリング」に合わせて片耳を水につけたまま呼吸する技術を身につけます。',
    '姿勢を崩さずスムーズに息継ぎができるようになると、苦しくなって途中で止まることがなくなり、25m以上の完泳が目前になります。',
    ARRAY[
      '息継ぎの際に頭を上に持ち上げず、横を向いて口元だけ水上に出せる',
      '呼吸のあと、素早く顔を元の真下向きに戻せる',
      'ビート板片手持ちやプルブイ補助で連続して横向き呼吸ができる'
    ]
  ),
  (
    11,
    'クロール',
    'クロール12.5m（息継ぎあり・フォーム安定）',
    'キック・腕回し・横向き呼吸の3つを連動させ、一定のテンポで12.5mを泳ぎ切る段階です。呼吸のタイミングで足が止まらないようリズムを整えます。',
    '学校水泳の中間目標（12.5m）を自信を持ってクリアでき、残り半分を泳ぎ切るためのペース配分と体力がつきます。',
    ARRAY[
      '2〜3ストロークに1回など、決まったリズムで息継ぎを入れられる',
      '呼吸の瞬間もバタ足のリズムを止めずに動かし続けられる',
      'コースから大きく逸れずに12.5mを落ち着いて泳ぎ切れる'
    ]
  ),
  (
    12,
    'クロール',
    'クロール25m完泳（リズミカルな呼吸と継続）',
    '小学生・ジュニア水泳における大きな目標である「25m完泳」を達成するステップです。スタートの壁蹴りからゴールタッチまで、呼吸と姿勢のバランスを維持して泳ぎ切ります。',
    '学校水泳の25m検定合格はもちろん、「最後まで泳ぎ切れた」という大きな達成感が自信となり、次の背泳ぎ・平泳ぎへの意欲に繋がります。',
    ARRAY[
      '途中で足を着いたり立ち止まったりせず、25mを完泳できる',
      '後半に疲れても呼吸を止めず、水中で息を吐いてから吸える',
      'ゴールまで水平な姿勢を保ち、両手または片手で壁タッチできる'
    ]
  ),
  (
    13,
    '背泳ぎ・平泳ぎ',
    '背浮きと背面キック（12.5m）',
    '仰向けの姿勢は常に顔が水面に出ているため、呼吸がしやすい反面、後頭部まで水につけて腰を高く保つバランス感覚が必要です。まずは安心して背浮きする姿勢を習得します。',
    '仰向けで落ち着いて浮く技術は、背泳ぎの上達だけでなく、着衣泳などの水難事故防止スキルとしても一生役立つ大切な力です。',
    ARRAY[
      '耳が水に浸かる位置まで後頭部を預け、あごを軽く引いて天井を見られる',
      'お腹を水面へ持ち上げる意識で、腰が落ちない背浮きができる',
      '膝が水面から飛び出さないしなやかな背面キックで12.5m進める'
    ]
  ),
  (
    14,
    '背泳ぎ・平泳ぎ',
    '背泳ぎ25m完泳（ローリングと左右対称の腕回し）',
    '左右の肩を交互に軽く回すローリングを使いながら、小指から入水して親指から抜く背泳ぎ特有のストロークを身につけます。',
    'クロールとは異なる仰向けの全身連動を習得することで、水中でのボディコントロール力が高まり、25mを一定ペースで優雅に泳ぎ切れます。',
    ARRAY[
      '小指から真っすぐ入水し、体の横をなぞるように水をかき切れる',
      '左右の腕のテンポを揃えて、蛇行せず真っすぐ25m泳げる',
      '一定の呼吸リズムを保ち、落ち着いてゴールタッチができる'
    ]
  ),
  (
    15,
    '背泳ぎ・平泳ぎ',
    '平泳ぎのかえる足（あおり足防止とキック推進力）',
    '平泳ぎは他の泳法と異なり、足首を返して足の裏と内腿で水を挟み込む「かえる足（ウェッジキック）」が推進力の要です。あおり足になりやすい左右のズレを丁寧に修正します。',
    '正しいかえる足が身につくと、少ないエネルギーで長く進む平泳ぎの特徴を活かせるようになり、遠泳や学校水泳の50m・100m挑戦の土台ができます。',
    ARRAY[
      'かかとをお尻に引きつけ、つま先を外側へしっかり向けられる',
      '左右対称に半円を描くように水を蹴り、最後に両足をピタッと閉じられる',
      '蹴ったあと、足を閉じたまま伸びる「グライド（伸び）」の時間を取れる'
    ]
  ),
  (
    16,
    '背泳ぎ・平泳ぎ',
    '平泳ぎ25m完泳（腕と足のタイミング・グライド）',
    '平泳ぎは「手のかき・呼吸 → 足の引きつけ → キック → 伸び（グライド）」という順番のリズムがすべてです。手と足が同時に動いてしまわないよう、タイミングを整理して25mを泳ぎます。',
    'クロール・背泳ぎ・平泳ぎの3泳法を25mずつ完泳できるようになり、泳ぐ目的や疲れ具合に合わせて泳ぎ方を選べるようになります。',
    ARRAY[
      '「プルで顔を上げて吸い、キックで顔を戻して伸びる」順番で動ける',
      'ひと蹴りごとに1秒〜2秒の「伸び」を作り、滑らかに進める',
      '反則（あおり足やバタ足混入）のないフォームで25mを完泳できる'
    ]
  ),
  (
    17,
    '4泳法・発展',
    'バタフライのドルフィンキック（体幹からのうねり）',
    '両足を揃えて打つドルフィンキックは、膝先だけで蹴るのではなく、胸やみぞおちから骨盤、足先へと波を伝える体幹のしなやかな連動が鍵となります。',
    '体幹主導の動きが身につくことで、バタフライの習得はもちろん、クロールや背泳ぎのスタート・ターン後の水中動作のスピードも大きく向上します。',
    ARRAY[
      '両足をぴったり揃えたまま、胸の沈み込みと腰の反動を使って蹴れる',
      '水面で水しぶきを上げすぎず、足の甲で水を押し下げる感覚がある',
      '壁を蹴った後のストリームラインから連続ドルフィンキックができる'
    ]
  ),
  (
    18,
    '4泳法・発展',
    'バタフライ25m完泳（2キック1プルと呼吸タイミング）',
    '「手が水に入る瞬間の第1キック」と「水を後ろへ押し出す瞬間の第2キック」のリズム（2キック1プル）を身につけ、力任せではない効率的なバタフライを完成させます。',
    'バタフライ25m完泳により、競泳4泳法すべてを正しく泳ぎ切れるようになり、水泳に対する確かな技術的自信が得られます。',
    ARRAY[
      '入水時とプッシュ時の2回のキックを腕の動きと調和させて打てる',
      '両腕が後ろから前へ抜けるタイミングで無理なく前に呼吸できる',
      'リズムを保ったまま両手タッチで25mを完泳できる'
    ]
  ),
  (
    19,
    '4泳法・発展',
    'クイックターンと壁蹴り（折り返し技術の習得）',
    '25m以上の距離を途切れずに泳ぐためには、壁での減速を抑えてスムーズに折り返すターン技術と、壁を強く蹴ってストリームラインへ繋ぐ流れが重要になります。',
    '50m・100mといった長距離泳や、学校・地域記録会でのタイム向上、個人メドレーでの種目切り替えに直結します。',
    ARRAY[
      '壁との距離を目測し、スピードを落とさずに前回りやタッチターンができる',
      '両足で壁を真っすぐ力強く蹴り出し、けのび姿勢を作れる',
      'ターン後の浮き上がり動作からスムーズに泳ぎを再開できる'
    ]
  ),
  (
    20,
    '4泳法・発展',
    '100m個人メドレー完泳（4泳法の統合と持久力）',
    'バタフライ・背泳ぎ・平泳ぎ・クロールの4泳法を各25mずつ正しいルールとターンで泳ぎ切る、スイムパートナーズ20段階ステップの集大成です。',
    '4泳法を自在に泳ぎ分ける高い技術と全身持久力を獲得し、生涯スポーツとして水泳を楽しみ続けられる確かな土台が完成します。',
    ARRAY[
      'バタフライ→背泳ぎ→平泳ぎ→クロールの順で各25mを正しいフォームで泳げる',
      '種目ごとのルールに沿った壁タッチとターン切り替えができる',
      '100mを通して呼吸とペースを安定させ、余裕を持って完泳できる'
    ]
  )
ON CONFLICT (level) DO UPDATE SET
  category = EXCLUDED.category,
  title = EXCLUDED.title,
  why_important = EXCLUDED.why_important,
  goal_connection = EXCLUDED.goal_connection,
  check_points = EXCLUDED.check_points;

-- 7. パフォーマンス向上のためのインデックス（べき等作成）
CREATE INDEX IF NOT EXISTS idx_lessons_student_date_desc
  ON public.lessons (student_id, lesson_date DESC);

CREATE INDEX IF NOT EXISTS idx_lesson_media_lesson_order
  ON public.lesson_media (lesson_id, display_order ASC);

CREATE INDEX IF NOT EXISTS idx_lesson_schedules_student_start
  ON public.lesson_schedules (student_id, start_time DESC);

CREATE INDEX IF NOT EXISTS idx_lesson_schedules_student_billing
  ON public.lesson_schedules (student_id, billing_status);

CREATE INDEX IF NOT EXISTS idx_student_coaches_student_id
  ON public.student_coaches (student_id);

CREATE INDEX IF NOT EXISTS idx_students_auth_user_id
  ON public.students (auth_user_id)
  WHERE auth_user_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_students_line_user_id
  ON public.students (line_user_id)
  WHERE line_user_id IS NOT NULL;
