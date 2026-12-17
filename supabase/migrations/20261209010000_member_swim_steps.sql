-- =============================================================================
-- 会員マイページ：Step 1〜20（4ステージ制・おうち練習「やってみた！」）マイグレーション
-- 既存テーブル・データを破壊しない非破壊・べき等マイグレーション
-- =============================================================================

-- 1. students テーブル拡張（現在取り組み中のステップ・コーチからのひとこと）
ALTER TABLE public.students
  ADD COLUMN IF NOT EXISTS current_step integer NOT NULL DEFAULT 1 CHECK (current_step BETWEEN 1 AND 20),
  ADD COLUMN IF NOT EXISTS coach_step_memo text;

COMMENT ON COLUMN public.students.current_step IS '生徒が現在取り組んでいるスイムステップ番号（1〜20）';
COMMENT ON COLUMN public.students.coach_step_memo IS '担当コーチからの現在のステップに対するひとことメモ';

-- 2. lesson_media テーブル拡張（フォーム動画とステップの紐づけ）
ALTER TABLE public.lesson_media
  ADD COLUMN IF NOT EXISTS step_number integer CHECK (step_number BETWEEN 1 AND 20);

COMMENT ON COLUMN public.lesson_media.step_number IS '関連するスイムステップ番号（1〜20、任意）';

-- 3. public.swim_steps（Step 1〜20 マスタテーブル）
CREATE TABLE IF NOT EXISTS public.swim_steps (
  step_number integer PRIMARY KEY CHECK (step_number BETWEEN 1 AND 20),
  stage_number integer NOT NULL CHECK (stage_number BETWEEN 1 AND 4),
  stage_name text NOT NULL,
  title text NOT NULL,
  why_important text NOT NULL,
  goal_connection text NOT NULL,
  pool_approaches text[] NOT NULL,
  home_practice_title text,
  home_practice_desc text,
  clear_criteria text NOT NULL
);

COMMENT ON TABLE public.swim_steps IS 'スイムパートナーズ Step 1〜20（4ステージ制）スキルマスタ';

ALTER TABLE public.swim_steps ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'swim_steps'
      AND policyname = 'Authenticated users can view swim_steps'
  ) THEN
    CREATE POLICY "Authenticated users can view swim_steps"
      ON public.swim_steps
      FOR SELECT
      TO authenticated
      USING (true);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'swim_steps'
      AND policyname = 'Admins can manage swim_steps'
  ) THEN
    CREATE POLICY "Admins can manage swim_steps"
      ON public.swim_steps
      FOR ALL
      TO authenticated
      USING (
        EXISTS (
          SELECT 1 FROM public.profiles p
          WHERE p.id = (SELECT auth.uid())
            AND p.role = 'admin'
        )
      )
      WITH CHECK (
        EXISTS (
          SELECT 1 FROM public.profiles p
          WHERE p.id = (SELECT auth.uid())
            AND p.role = 'admin'
        )
      );
  END IF;
END $$;

GRANT SELECT ON public.swim_steps TO authenticated;

-- 4. public.student_step_progress（ステップクリア＆おうち練習「やってみた！」記録）
CREATE TABLE IF NOT EXISTS public.student_step_progress (
  id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  student_id uuid REFERENCES public.students(id) ON DELETE CASCADE NOT NULL,
  step_number integer REFERENCES public.swim_steps(step_number) NOT NULL,
  cleared_at date,
  home_practice_done boolean NOT NULL DEFAULT false,
  home_practice_done_at timestamptz,
  UNIQUE(student_id, step_number)
);

COMMENT ON TABLE public.student_step_progress IS '生徒ごとのステップ習得状況とおうち練習実施ログ';

ALTER TABLE public.student_step_progress ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'student_step_progress'
      AND policyname = 'Students can view own step progress'
  ) THEN
    CREATE POLICY "Students can view own step progress"
      ON public.student_step_progress
      FOR SELECT
      TO authenticated
      USING (
        EXISTS (
          SELECT 1 FROM public.students s
          WHERE s.id = student_step_progress.student_id
            AND (s.auth_user_id = (SELECT auth.uid()) OR s.line_user_id = (SELECT auth.uid())::text)
        )
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'student_step_progress'
      AND policyname = 'Students can insert own step progress'
  ) THEN
    CREATE POLICY "Students can insert own step progress"
      ON public.student_step_progress
      FOR INSERT
      TO authenticated
      WITH CHECK (
        EXISTS (
          SELECT 1 FROM public.students s
          WHERE s.id = student_step_progress.student_id
            AND (s.auth_user_id = (SELECT auth.uid()) OR s.line_user_id = (SELECT auth.uid())::text)
        )
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'student_step_progress'
      AND policyname = 'Students can update own step progress'
  ) THEN
    CREATE POLICY "Students can update own step progress"
      ON public.student_step_progress
      FOR UPDATE
      TO authenticated
      USING (
        EXISTS (
          SELECT 1 FROM public.students s
          WHERE s.id = student_step_progress.student_id
            AND (s.auth_user_id = (SELECT auth.uid()) OR s.line_user_id = (SELECT auth.uid())::text)
        )
      )
      WITH CHECK (
        EXISTS (
          SELECT 1 FROM public.students s
          WHERE s.id = student_step_progress.student_id
            AND (s.auth_user_id = (SELECT auth.uid()) OR s.line_user_id = (SELECT auth.uid())::text)
        )
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'student_step_progress'
      AND policyname = 'Coaches and admins can manage step progress'
  ) THEN
    CREATE POLICY "Coaches and admins can manage step progress"
      ON public.student_step_progress
      FOR ALL
      TO authenticated
      USING (
        EXISTS (
          SELECT 1 FROM public.profiles p
          WHERE p.id = (SELECT auth.uid())
            AND p.role = 'admin'
        )
        OR EXISTS (
          SELECT 1 FROM public.students s
          WHERE s.id = student_step_progress.student_id
            AND s.coach_id = (SELECT auth.uid())
        )
        OR EXISTS (
          SELECT 1 FROM public.student_coaches sc
          WHERE sc.student_id = student_step_progress.student_id
            AND sc.coach_id = (SELECT auth.uid())
        )
      )
      WITH CHECK (
        EXISTS (
          SELECT 1 FROM public.profiles p
          WHERE p.id = (SELECT auth.uid())
            AND p.role = 'admin'
        )
        OR EXISTS (
          SELECT 1 FROM public.students s
          WHERE s.id = student_step_progress.student_id
            AND s.coach_id = (SELECT auth.uid())
        )
        OR EXISTS (
          SELECT 1 FROM public.student_coaches sc
          WHERE sc.student_id = student_step_progress.student_id
            AND sc.coach_id = (SELECT auth.uid())
        )
      );
  END IF;
END $$;

GRANT SELECT, INSERT, UPDATE ON public.student_step_progress TO authenticated;

-- 5. Step 1〜20 シード投入（べき等 upsert）
INSERT INTO public.swim_steps (
  step_number,
  stage_number,
  stage_name,
  title,
  why_important,
  goal_connection,
  pool_approaches,
  home_practice_title,
  home_practice_desc,
  clear_criteria
)
VALUES
  (
    1,
    1,
    '水慣れ',
    'プールへの入水と水しぶきに慣れる',
    '水を怖がらずに「プールは安全で楽しい場所」と感じることが、すべての泳法習得の出発点になります。自分のペースで水に触れ、顔や体に水がかかる感覚に心身を慣らしていきます。',
    '水への緊張がほぐれることで、学校水泳の授業でも落ち着いて先生の話を聞けるようになり、次の顔つけ練習へスムーズに進めます。',
    ARRAY['階段・プールサイドからの安全な入水練習', '両手での水しぶきキャッチ遊び', '肩まで浸かってのリラックス歩行'],
    'お風呂で肩まで浸かって「1・2・3」カウント',
    '保護者の方と一緒に湯船へ肩までゆっくり浸かり、手のひらで水面をやさしく叩いて水しぶきに慣れる遊びを1分間行います。',
    'コーチと一緒に落ち着いて入水し、肩まで水に浸かりながら水しぶきを怖がらずに受け入れられること。'
  ),
  (
    2,
    1,
    '水慣れ',
    '口・鼻のブクブク呼吸と顔洗い',
    '水中で息を止めるのではなく「口や鼻から息を吐き出す」感覚を覚えることで、水を飲んでしまう不安が減り、呼吸への抵抗感がなくなります。',
    '水中で安定して息を吐く習慣は、クロールの横向き呼吸や平泳ぎの息継ぎなど、すべての泳ぎにおける呼吸リズムの土台になります。',
    ARRAY['両手ですくった水での顔洗い', '水面へ口元をつけてのブクブク発声', '鼻からゆっくり空気を出すハミング練習'],
    '洗面器や湯船でブクブク10回チャレンジ',
    '両手ですくったお湯で顔を洗ったあと、口元を水面につけて「ブクブクパッ」と連続して息を吐き出す練習を行います。',
    '慌てて顔を拭わずに水を受け入れ、口元を水面につけて連続でブクブクと息を吐き続けられること。'
  ),
  (
    3,
    1,
    '水慣れ',
    '顔つけ・水中開眼（3秒〜5秒）',
    'おでこまでしっかり水につけ、水中で目を開けることで「水の中でも周りがよく見える」という安心感が生まれ、姿勢を崩さず前を向けるようになります。',
    '水中での視界と方向感覚が安定することで、壁を蹴って真っすぐ進む「けのび」や25m完泳に向けたコース取りが正確になります。',
    ARRAY['あご・口・鼻・おでこまでの段階的な顔つけ', '水中でのジャンケン・指の本数当てゲーム', '顔を上げたあとの呼吸リセット練習'],
    'お風呂の湯面で3秒おでこまで顔つけ',
    'お風呂で息を軽く吸ってから「1・2・3」と心の中で数えながら顔をお湯につけ、ゆっくり顔を上げて息を整えます（ゴーグル可）。',
    'おでこまで顔全体を3秒〜5秒水につけ、水中で目を開けてコーチの手や水底を確認できること。'
  ),
  (
    4,
    1,
    '水慣れ',
    'ボビング（リズミカルな呼吸と水中ジャンプ）',
    '「水上で吸って、水中で吐く」という水泳特有の呼吸切り替えを、上下のジャンプ動作と連動させて体に覚えさせます。足がつかない深さへの不安も和らぎます。',
    '連続した呼吸リズムが身につくことで、学校水泳の安全指導や長い距離を息継ぎしながら泳ぎ切る持久力の基礎が整います。',
    ARRAY['壁につかまってのゆっくり上下ボビング', '水中で息を吐き切るリズムジャンプ', '足が離れても床を蹴って戻る安心練習'],
    'お風呂で「しゃがんでブク・立ってパッ」',
    '浴槽に座った状態から軽くかがんで口元まで浸かり、水中で息を吐き出してから上体を起こして口で吸うリズムを5回くり返します。',
    '頭まで潜って水中で息を吐き切り、水面に出た瞬間に自然に吸う動作を5回以上リズムよく連続で行えること。'
  ),
  (
    5,
    1,
    '水慣れ',
    '水中バランスと安全な立ち上がり動作',
    '前に傾いたり浮き上がったりしたあと、自分のタイミングで足を下ろして安全に立ち上がれるようになることで、「いつでも立てる」という精神的な余裕が生まれます。',
    '水中での姿勢コントロールが身につくことで、次のステージである「脱力して浮く」練習へ不安なく移行できます。',
    ARRAY['前かがみ姿勢から膝を胸に引き寄せての立ち上がり', '水中での方向転換・バランス遊び', '深い場所を想定した落ち着きコントロール'],
    'リビングで「おひざ抱え・すとん立ち」確認',
    'プールに入る前のイメージトレーニングとして、おへそを見る姿勢から膝を引き寄せて両足をしっかり床につく流れを確認します。',
    '顔をつけたり前傾姿勢になったりした状態から、慌てずに膝を引き寄せて両足で安定して立ち上がれること。'
  ),
  (
    6,
    2,
    '浮く・姿勢',
    'くらげ浮き・だるま浮き（脱力して浮く感覚）',
    '人間は息を吸って力を抜けば自然と水に浮きます。力んで手足をばたつかせるのではなく、水の浮力に体を預ける感覚を体感することが上達の近道です。',
    '無駄な力みが抜けることで、少ない体力で楽に長く進めるようになり、万が一の際にも落ち着いて浮いて待てる安全スキルにも繋がります。',
    ARRAY['両膝を抱えるだるま浮きの脱力練習', '手足を垂らして背中を水面へ預けるくらげ浮き', '呼吸の吸い込み量による浮力変化の体感'],
    'おふとんの上で全身脱力「ぐにゃぐにゃ確認」',
    '仰向けやうつ伏せで横になり、肩と首の力をふっと抜く感覚を保護者の方と一緒に1分間確認します。力まない姿勢づくりの練習です。',
    '首や肩に過度な力を入れず、だるま浮きまたはくらげ浮きの姿勢で3秒以上浮いてから自分で立ち上がれること。'
  ),
  (
    7,
    2,
    '浮く・姿勢',
    'けのび（ストリームライン・壁蹴り姿勢）',
    '頭の後ろで腕をまっすぐ組み、指先からつま先まで一直線にする「ストリームライン」は、水の抵抗を最小限に抑える水泳の基本姿勢です。',
    'きれいなけのび姿勢ができると、ひと蹴りでぐんと前に進む感覚を味わえ、25m完泳時に後半までスピードとフォームを保てるようになります。',
    ARRAY['陸上での耳の後ろ腕挟みフォームチェック', '両足での力強い壁蹴りスタート', 'あご引き＆真下視線でのロンググライド'],
    '壁に背中をつけて15秒ストリームライン',
    '家の壁にかかと・お尻・背中・後頭部をつけて立ち、両腕を耳の後ろにまっすぐ重ねて15秒キープし、一直線の姿勢を体に覚えさせます。',
    '耳の後ろで両腕を挟み、あごを引いて視線を真下に向けた一直線姿勢のまま、壁を蹴って3m〜5m滑らかに進めること。'
  ),
  (
    8,
    2,
    '浮く・姿勢',
    'ビート板キック（7m〜12.5m）',
    'ビート板で上半身を安定させながら、膝を曲げすぎず股関節から大きくしなやかに足を動かす正しいバタ足の基礎を作ります。',
    '推進力を生む下半身のキックが安定することで、腕を回し始めたときに体が沈みにくくなり、クロール習得が格段に早まります。',
    ARRAY['プールサイド腰掛けでの足首やわらかキック', '顔を上げてのビート板ストレートキック', '顔をつけて息吐きを組み合わせたキック推進'],
    'お布団・イスに座って「やわらか足首バタ足」',
    '膝をピンと伸ばしすぎず太ももの付け根から大きく動かすイメージで、足首の力を抜いたバタ足を左右交互に20回行います。',
    '太ももの付け根から大きく足を動かし、自転車こぎにならず水面を軽く叩くキックで7m〜12.5mを進み切れること。'
  ),
  (
    9,
    2,
    '浮く・姿勢',
    'ノーブレ・けのびキック（顔をつけたまま12.5m）',
    'ビート板を使わずにストリームラインを組んだままキックで進むことで、上半身のバランスと下半身のキックを一体化させます。',
    '腕を動かさなくても真っすぐ浮いて進める姿勢が完成するため、学校水泳で重視される12.5m・25mクロールへの準備が整います。',
    ARRAY['ストリームラインからのスムーズなキック接続', '細かい息吐きを伴う水平姿勢維持', '12.5mラインを目指すバランス推進練習'],
    '立ち姿勢でストリームライン＋息吐き練習',
    '両腕を耳の後ろで組んだ姿勢のまま「スーッ」と細く長く5秒かけて息を吐く練習を3回行い、力まず姿勢を保つコツを掴みます。',
    'ストリームラインを崩さずに腰・足を水面近くへ保ち、途中で立ち止まらず12.5mを真っすぐキックで進めること。'
  ),
  (
    10,
    2,
    '浮く・姿勢',
    '背浮きと背面キック（12.5m）',
    '仰向けの姿勢は常に顔が水面に出ているため呼吸がしやすい反面、後頭部まで水につけて腰を高く保つバランス感覚が必要です。安心して浮ける基礎を固めます。',
    '仰向けで落ち着いて浮く技術は、背泳ぎの上達だけでなく、着衣泳などの水難事故防止スキルとしても一生役立つ大切な力です。',
    ARRAY['耳まで水に預けるリラックス背浮き', 'お腹を天井へ持ち上げる水平バランス調整', '膝が水面から出ないしなやかな背面キック'],
    'お風呂やベッドで「耳まで預けて上向きリラックス」',
    'おうちのお布団で仰向けになり、あごを軽く引いて天井をまっすぐ見る頭の角度と、お腹をすっと伸ばす感覚を確認します。',
    '耳が水に浸かる位置まで後頭部を預けて腰を落とさずに背浮きができ、しなやかな背面キックで12.5m進めること。'
  ),
  (
    11,
    3,
    'クロール',
    '板なしキック＆片手クロール（基本のキャッチ動作）',
    '両腕を交互に回す前に、片手ずつ水をしっかり捉えて後ろへ押し出す「キャッチ・プル」の軌道と、体の軸を保つ感覚を養います。',
    '腕が水を空振りせず確実に前に進む感覚が掴めることで、少ないストローク数で楽に25mを進むきれいなクロールに繋がります。',
    ARRAY['前伸ばし手の位置固定ドリル', '指先を自然に保った片手キャッチ・プル練習', '肘を軽く持ち上げるリカバリー動作'],
    '鏡の前で「片手ゆっくり大きく腕回し」',
    '立った姿勢で軽く前傾し、耳の横から太ももの横まで大きく水を押すイメージで片腕ずつ5回ずつゆっくり回します。',
    '前に伸ばした手が下がらず体の中心線を保ったまま、水を後ろへ押す片手ストロークとバタ足を連動できること。'
  ),
  (
    12,
    3,
    'クロール',
    'ローリングと横向き呼吸（息継ぎの基本動作）',
    'クロールで最もつまずきやすいのが息継ぎです。顔を正面に上げてしまうとお尻が沈むため、体ごと横に傾ける「ローリング」に合わせて片耳を水につけたまま呼吸する技術を身につけます。',
    '姿勢を崩さずスムーズに息継ぎができるようになると、苦しくなって途中で止まることがなくなり、25m以上の完泳が目前になります。',
    ARRAY['腰と肩を連動させる気をつけローリング', '片耳を水につけたままの横向き呼吸キャッチ', '呼吸後に素早く真下へ顔を戻すテンポ練習'],
    'リビングで「気をつけローリング＆横パッ呼吸」',
    'まっすぐ立って前を向き、体を少し横に傾けながら顎を肩へ寄せるように横を向いて「パッ」と息を吸う首の向きを確認します。',
    '頭を上に持ち上げず片耳を残した横向き呼吸ができ、呼吸のあと素早く顔を真下向きに戻して姿勢を保てること。'
  ),
  (
    13,
    3,
    'クロール',
    'クロール12.5m（息継ぎあり・フォーム安定）',
    'キック・腕回し・横向き呼吸の3つを連動させ、一定のテンポで12.5mを泳ぎ切る段階です。呼吸のタイミングで足が止まらないようリズムを整えます。',
    '学校水泳の中間目標（12.5m）を自信を持ってクリアでき、残り半分を泳ぎ切るためのペース配分と持久力がつきます。',
    ARRAY['2〜3ストロークに1回の規則的な息継ぎ練習', '呼吸の瞬間も止めない連続バタ足意識', '目線安定によるコース直進フォーム整理'],
    '「1・2・3・パッ」クロールリズム手拍子',
    '「イチ・ニ・サン（呼吸パッ）」の4拍子に合わせて、腕を回すタイミングと息を吸う瞬間を声に出しながら1分間イメージ練習します。',
    '決まった呼吸リズムを保ち、息継ぎの瞬間にキックを止めず、コースから大きく逸れずに12.5mを泳ぎ切れること。'
  ),
  (
    14,
    3,
    'クロール',
    'クロール25m完泳（リズミカルな呼吸と継続）',
    '小学生・ジュニア水泳における大きな目標である「25m完泳」を達成するステップです。スタートの壁蹴りからゴールタッチまで、呼吸と姿勢のバランスを維持して泳ぎ切ります。',
    '学校水泳の25m完泳はもちろん、「最後まで泳ぎ切れた」という大きな達成感が自信となり、次の4泳法挑戦への意欲に繋がります。',
    ARRAY['壁蹴りストリームラインからの滑らかな泳ぎ出し', '後半のペース維持と水中での確実な息吐き', 'ゴール壁までの姿勢保持と正確なタッチ'],
    '深呼吸リズム「4秒吐いて1秒吸う」練習',
    'おうちで「フーッ」と4秒間かけて息を吐き切り、「パッ」と1秒で素早く吸う呼吸サイクルを5セット練習し、後半の息切れを防ぎます。',
    '途中で足を着いたり立ち止まったりせず、水中で息を吐く呼吸リズムと水平姿勢を保って25mを完泳できること。'
  ),
  (
    15,
    3,
    'クロール',
    'きれいなフォームでのクロール50m・ペース維持',
    '25mを泳ぎ切れるようになったあと、腕を大きく伸ばす「伸び」と一定ペースの呼吸を組み合わせることで、疲れにくくきれいなフォームで50m以上を余裕を持って泳げる力を養います。',
    '長い距離を楽に泳げるフォームが定着すると、記録会への挑戦や長距離泳、そして他泳法を学ぶ際の全身持久力の土台が完成します。',
    ARRAY['入水後のひと伸びを意識したキャッチアップ練習', '折り返しタッチからのスムーズな再スタート', '50mを通したストロークテンポ安定練習'],
    '大きく前へ伸ばす「グライド肩伸ばし」ストレッチ',
    '両手を組んで頭の上へぐーっと背伸びし、左右交互に斜め上へ手を伸ばして肩甲骨周りの柔軟性を高めます。',
    '前半から力みすぎず一定のリズムを保ち、腕を大きく使いながらきれいなフォームで50mを落ち着いて泳ぎ切れること。'
  ),
  (
    16,
    4,
    '4泳法',
    '背泳ぎ25m完泳（ローリングと左右対称の腕回し）',
    '左右の肩を交互に軽く回すローリングを使いながら、小指から入水して親指から抜く背泳ぎ特有のストロークと安定した直線移動を身につけます。',
    'クロールとは異なる仰向けの全身連動を習得することで、水中でのボディコントロール力が高まり、25mを一定ペースで優雅に泳ぎ切れます。',
    ARRAY['耳の横への小指入水＆手のひら外側セット', '体の横を最後まで押すフィニッシュ練習', '天井基準を保った左右対称ローリング'],
    '仰向けエア背泳ぎ（肩のローリング確認）',
    '立った姿勢または仰向けで、小指側から腕が頭の上へ上がる動きと肩を交互に軽く引く動きをゆっくり確認します。',
    '耳の横から小指で入水して蛇行せずに真っすぐ進み、一定の呼吸とテンポで背泳ぎ25mをゴールタッチまで泳ぎ切れること。'
  ),
  (
    17,
    4,
    '4泳法',
    '平泳ぎのかえる足（あおり足防止とキック推進力）',
    '平泳ぎは他の泳法と異なり、足首を返して足の裏と内腿で水を挟み込む「かえる足（ウェッジキック）」が推進力の要です。左右のズレを防ぎ、しっかり進む足を育てます。',
    '正しいかえる足が身につくと、少ないエネルギーで長く進む平泳ぎの特徴を活かせるようになり、遠泳や学校水泳の長距離挑戦にも役立ちます。',
    ARRAY['プールサイドでの足首返し＆つま先外向き確認', 'ビート板持ちでの左右対称ウェッジキック', '蹴ったあとに2秒伸ばすグライド練習'],
    'お布団でうつぶせ「かえる足首くるん」チェック',
    'うつぶせで膝を軽く曲げ、つま先を外側に向けて足首を90度に返す形と、かかとをくっつけて足を伸ばす動きを10回練習します。',
    '左右対称にかかとを引きつけてつま先を外側へ返し、あおり足にならずに水を挟んで蹴り、伸びの時間を取れること。'
  ),
  (
    18,
    4,
    '4泳法',
    '平泳ぎ25m完泳（腕と足のタイミング・グライド）',
    '平泳ぎは「手のかき・呼吸 → 足の引きつけ → キック → 伸び（グライド）」という順番のリズムがすべてです。手と足が同時に動いてしまわないよう、タイミングを整理して25mを泳ぎます。',
    'クロール・背泳ぎ・平泳ぎの3泳法を25mずつ完泳できるようになり、泳ぐ目的や疲れ具合に合わせて泳ぎ方を選べるようになります。',
    ARRAY['プル・ブレス・キック・グライドの分解リズム練習', '呼吸で頭を上げすぎないあご引き動作', 'ひと蹴りごとの「1・2」グライド推進'],
    '声に出して「パッ（手）・くるん（足）・スーッ（伸び）」',
    'おうちで平泳ぎの順番「手で丸を描いて息を吸い、足を引きつけて蹴ったら、手を伸ばして2秒スーッと伸びる」リズムを3回くり返します。',
    '手のかきとキックの順番が崩れず、ひと蹴りごとの伸びを活かした正しいフォームで平泳ぎ25mを完泳できること。'
  ),
  (
    19,
    4,
    '4泳法',
    'バタフライ（ドルフィンキックと2キック1プル・25m）',
    '体幹からのしなやかなうねりで両足を揃えて打つドルフィンキックと、「入水時」と「押し出し時」の2回のキックを腕に合わせるリズム（2キック1プル）を身につけます。',
    '競泳4泳法すべてを正しく泳ぎ切ることで、全身の連動性と体幹の強さが高まり、水泳に対する確かな技術的自信が得られます。',
    ARRAY['けのび姿勢からの胸主導ドルフィンキック', '第1キック・第2キックのリズム分解練習', '前方への無理のない低い呼吸と両手タッチ'],
    '立って「お腹・腰の波打ちイルカ運動」',
    '両足を揃えて立ち、胸を軽く前へ出して腰を後ろへ引く小さな波の動きを10回行い、膝だけを使わない体幹のうねりを確認します。',
    '2キック1プルのリズムと無理のない前方呼吸を保ったまま、両手同時タッチでバタフライ25mを完泳できること。'
  ),
  (
    20,
    4,
    '4泳法',
    'クイックターンと100m個人メドレー（4泳法の統合）',
    '壁での減速を抑えて素早く折り返すターン技術と、バタフライ・背泳ぎ・平泳ぎ・クロールの4泳法を各25mずつ正しいルールで泳ぎ切る、スイムパートナーズ20段階ステップの集大成です。',
    '4泳法とターン技術を自在に扱えるようになり、生涯スポーツとして長く安全に水泳を楽しみ続けられる確かな土台が完成します。',
    ARRAY['壁際での前回り・タッチターン＆けのび接続', '種目ごとのルールに沿ったターン切り替え', '100m個人メドレーを通したペース配分'],
    '4泳法の順番イメージ「バタ・背・平・クロール」',
    'おうちで4泳法それぞれの呼吸のタイミングと折り返し壁タッチのルールを復習し、100m完泳のレースイメージを組み立てます。',
    'バタフライ・背泳ぎ・平泳ぎ・クロールの各25mとターンを正しいルールで行い、余裕を持って100m個人メドレーを完泳できること。'
  )
ON CONFLICT (step_number) DO UPDATE SET
  stage_number = EXCLUDED.stage_number,
  stage_name = EXCLUDED.stage_name,
  title = EXCLUDED.title,
  why_important = EXCLUDED.why_important,
  goal_connection = EXCLUDED.goal_connection,
  pool_approaches = EXCLUDED.pool_approaches,
  home_practice_title = EXCLUDED.home_practice_title,
  home_practice_desc = EXCLUDED.home_practice_desc,
  clear_criteria = EXCLUDED.clear_criteria;

-- 6. パフォーマンス用インデックス（べき等作成）
CREATE INDEX IF NOT EXISTS idx_student_step_progress_student_id
  ON public.student_step_progress (student_id);

CREATE INDEX IF NOT EXISTS idx_lesson_media_step_number
  ON public.lesson_media (step_number)
  WHERE step_number IS NOT NULL;
