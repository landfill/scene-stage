\version "2.24.0"

%{
  창가에 머문 오후 (A Windowsill Afternoon)
  피아노 독주를 위한 창작곡 — 3/8, 내림가장조, Andante dolce (8분음표 = 124)

  구성 (총 86마디, MIDI 기준 2분 10초, 오디오는 잔향 포함 2분 12초)
    도입      1–4    왼손이 먼저 바탕을 깔고, 4마디에 오른손이 작게 비침
    주제 A    5–20   8+8마디. 꼭대기음 F–E♭–D♭–C–B♭로 완만히 내려옴, 12·20마디는 왼손만
    주제 A′   21–36  같은 윤곽, 꼭대기음·끝음·베이스 위치 변화(21–27마디 베이스 순차 하행)
    중간부 B  37–56  바단조·다단조 색채, D♭ → D♭m(F♭) 차용화음(40·48·54마디), 44마디 C7
    주제 A″   57–72  익숙한 선율은 그대로, 옥타브 베이스로 저음을 넓힘,
                     60·71마디 내성, 66–69마디 겹음, 68마디 C6에서 mf 정점
    코다      73–86  동기를 짧게 회상하며 음표 수를 줄임, F–F♭–E♭ 하행 후 으뜸화음

  동기: 16분쉼표 뒤에 시작해 6도(또는 5도) 위로 올랐다가 두 걸음 내려오는 한 마디짜리 아치
        (예: 5마디 E♭4–C5–B♭4–A♭4). 꼭대기음에는 테누토를 붙여 중심음을 표시함.

  점검 기록
    [실행함] LilyPond 2.24.3으로 컴파일 — 최종본 경고·오류 0건, 마디선 검사(|) 전 마디 통과
    [실행함] MIDI 분석(mido) — 양손 모두 86마디 끝(49,536틱)에서 끝남, 모든 음이 16분음표 격자 위,
             오른손 동시음 최대 7반음, 왼손 최대 12반음(A″ 옥타브 베이스) — 옥타브 초과 0건,
             양손 교차 0건, 같은 건반을 양손이 동시에 누르는 경우 0건, 페달 85회 교체
    [실행함] 악보 PDF(3쪽)를 이미지로 렌더링해 확인 후 수정:
             35마디 p와 쉼표 접촉, 57마디 mp와 겹세로줄 겹침, 다성 마디 뒤 구절 슬러가 아래로 뒤집힘
    [실행함] FluidSynth 2.3.4 + FluidR3_GM(Acoustic Grand)로 WAV 렌더링 후 MP3 변환, 디코딩 오류 없음
    [실행함] 오디오 수치 점검(K-가중 마디별 음량, 양손을 따로 렌더링해 비교):
             오른손이 왼손보다 구간 평균 +4.7 ~ +9.5 dB, 가장 큰 마디는 68–71(정점),
             왼손만 남는 마디는 앞 마디보다 약 6–10 dB 작음,
             코다 4마디 평균 -37.4 → -40.1 → -44.5 dB로 약해짐,
             마디 길이 1.45초 → 84마디 2.25초 → 86마디 3.21초로 느려짐
    [하지 못함] 사람 귀로 직접 들어 보는 청취 확인 — 실행 환경에 스피커가 없어 수치로만 점검함
    [하지 못함] 실제 피아노 연주로 운지 확인 — 음역·간격 수치 점검만 함

  MIDI 메모: 악보에 적힌 rit./poco rit./a tempo/페르마타 외에, 구절 끝(12·20·28·36·44·52·72마디)
  마지막 8분음표에 아주 작은 감속(124 → 116~118)을 MIDI에만 넣어 자연스러운 루바토를 흉내 냄.
  왼손 음량 범위는 오른손의 약 60%로 두어 반복 화음이 선율을 가리지 않게 함.
%}

#(set-global-staff-size 19)

\paper {
  #(set-paper-size "a4")
  top-margin = 12\mm
  bottom-margin = 12\mm
  left-margin = 15\mm
  right-margin = 15\mm
  ragged-last-bottom = ##f
  page-count = #3
  system-system-spacing.basic-distance = #14
  system-system-spacing.minimum-distance = #12
  markup-system-spacing.basic-distance = #10
}

\header {
  title = "창가에 머문 오후"
  subtitle = "A Windowsill Afternoon — for piano solo"
  composer = "Original composition, 2026"
  tagline = ##f
}

% MIDI 강약 표: 기본표(p 0.55, mp 0.61, mf 0.68)보다 단계 차이를 조금 넓혀 p–mp–mf가 귀에 구분되게 함
#(define (gentle-dynamics s)
   (or (assoc-get s '(("ppp" . 0.30) ("pp" . 0.38) ("p" . 0.48)
                      ("mp" . 0.58) ("mf" . 0.74) ("f" . 0.82)))
       0.55))

% 테누토(--)를 MIDI에서도 살짝 강조되게: 꼭대기음(중심음)을 +9 velocity
tenuto = #(make-articulation 'tenuto 'midi-extra-velocity 9)
dashDash = \tenuto

global = {
  \key aes \major
  \time 3/8
}

%% ───────────────────────── 오른손 ─────────────────────────
rh = {
  \clef treble
  \tempo "Andante dolce" 8 = 124
  % ── 도입 1–4
  r4. | r4. | r4. |
  r16 bes'16( ees''16 des''16 bes'16 g'16) |                     % 4  V7

  % ── 주제 A 5–20
  r16 ees'16(\( c''8-- bes'16 aes'16) |                           % 5  I
  r16 aes'16( ees''8-- des''16 c''16) |                           % 6  I6
  r16 aes'16( f''8-- ees''16 des''16) |                           % 7  IV
  ees''8.( des''16 c''8)\) |                                      % 8  IVmaj7
  r16 f'16(\( des''8-- c''16 aes'16) |                            % 9  vi
  r16 f'16( aes'16 c''16-- bes'8) |                               % 10 ii7
  r16 ees'16( bes'8-- aes'16 g'16)\) |                            % 11 V7
  r4. |                                                           % 12 V7 (왼손만)
  r16 ees'16(\( c''8-- bes'16 aes'16) |                           % 13 I
  r16 g'16( ees''8-- des''16 c''16) |                             % 14 iii
  r16 aes'16( f''8-- ees''16 c''16) |                             % 15 vi
  r16 des''16( f''16 aes''16-- f''8)\) |                          % 16 IV
  ees''8.(\( des''16 c''16 bes'16) |                              % 17 ii7
  r16 bes'16( des''8-- c''16 bes'16 |                             % 18 V7
  aes'4.)\) |                                                     % 19 I
  r4. \breathe |                                                  % 20 I (왼손만)

  % ── 주제 A′ 21–36
  r16 ees'16(\( ees''8-- des''16 c''16) |                         % 21 I
  r16 bes'16( f''8-- ees''16 des''16) |                           % 22 V6/5
  r16 c''16( aes''8-- g''16 f''16) |                              % 23 vi
  g''8.( f''16 ees''8)\) |                                        % 24 iii6
  r16 aes'16(\( f''8-- ees''16 des''16) |                         % 25 IVmaj7
  r16 aes'16( ees''8-- des''16 c''16) |                           % 26 I6
  r16 f'16( des''8-- c''16 bes'16)\) |                            % 27 ii7
  r4. |                                                           % 28 V7 (왼손만)
  r16 c''16(\( aes''8-- g''16 ees''16) |                          % 29 I
  r16 c''16( g''8-- f''16 ees''16) |                              % 30 iii64
  r16 aes'16( f''8-- ees''16 c''16) |                             % 31 vi
  r16 des''16( f''16 bes''16-- aes''8)\) |                        % 32 IV
  f''8.(\( ees''16 des''16 c''16) |                               % 33 ii7
  r16 bes'16( ees''8-- des''16 bes'16 |                           % 34 V7
  << { \voiceOne c''4.--)\) }
     \new Voice { \voiceTwo r16 ees'16 aes'4 } >> \oneVoice \override PhrasingSlur.direction = #UP |     % 35 I
  r4. \breathe |                                                  % 36 I (왼손만)

  % ── 중간부 B 37–56
  r16 f'16(\( c''8-- bes'16 aes'16) |                             % 37 vi
  r16 aes'16( ees''8-- des''16 c''16) |                           % 38 vi7/E♭
  r16 aes'16( f''8-- ees''16 des''16) |                           % 39 IV
  r16 aes'16( fes''8-- ees''16 des''16)\) |                       % 40 iv (D♭m)
  r16 ees''16(\( g''8-- f''16 ees''16) |                          % 41 iii
  r16 f'16( des''8-- c''16 aes'16) |                              % 42 vi
  r16 f'16( aes'16 c''16-- bes'8)\) |                             % 43 ii7
  r4. |                                                           % 44 V7/vi (왼손만)
  r16 c''16(\( aes''8-- g''16 f''16) |                            % 45 vi
  r16 c''16( g''8-- f''16 ees''16) |                              % 46 iii6
  r16 des''16( f''16 aes''16-- f''8) |                            % 47 IV
  r16 des''16( fes''16 aes''16-- fes''8)\) |                      % 48 iv
  ees''8.(\( des''16 c''8) |                                      % 49 I6
  r16 f'16( des''8-- c''16 bes'16) |                              % 50 ii7
  r16 bes'16( ees''8-- des''16 bes'16)\) |                        % 51 V7
  r4. |                                                           % 52 V7 (왼손만)
  r16 aes'16(\( c''16 f''16-- ees''8) |                           % 53 IVmaj7
  r16 aes'16( c''16 fes''16-- ees''8) |                           % 54 iv(maj7)
  c''4.--( |                                                      % 55 I64
  bes'8)\) r8 r8 \breathe |                                       % 56 V7

  % ── 주제 A″ 57–72
  r16 ees'16(\( c''8-- bes'16 aes'16) |                           % 57 I (익숙한 선율 그대로)
  r16 aes'16( ees''8-- des''16 c''16) |                           % 58 I6
  r16 aes'16( f''8-- ees''16 des''16) |                           % 59 IV
  << { \voiceOne ees''8.( des''16 c''8)\) }
     \new Voice { \voiceTwo aes'4. } >> \oneVoice \override PhrasingSlur.direction = #UP |               % 60 IVmaj7
  r16 f'16(\( des''8-- c''16 aes'16) |                            % 61 vi
  r16 f'16( aes'16 c''16-- bes'8) |                               % 62 ii7
  r16 ees'16( bes'8-- aes'16 g'16)\) |                            % 63 V7
  r4. |                                                           % 64 V7 (왼손만, cresc.)
  r16 aes'16(\( ees''8-- des''16 c''16) |                         % 65 I
  r16 c''16( <ees'' g''>8-- f''16 ees''16) |                      % 66 iii
  r16 c''16( <f'' aes''>8-- g''16 f''16) |                        % 67 vi
  r16 f''16( <aes'' c'''>8-- bes''16 aes''16)\) |                 % 68 IVmaj7 (정점 mf)
  r16 des''16(\( <f'' bes''>8-- aes''16 f''16) |                  % 69 ii7
  r16 bes'16( g''8-- f''16 ees''16) |                             % 70 V7
  << { \voiceOne ees''8.( des''16 c''8)\) }
     \new Voice { \voiceTwo aes'4. } >> \oneVoice \override PhrasingSlur.direction = #UP |               % 71 I
  r4. \breathe |                                                  % 72 I (왼손만)

  % ── 코다 73–86
  r16 ees'16(\( c''8-- bes'16 aes'16) |                           % 73 I
  r16 aes'16( f''8-- ees''8) |                                    % 74 IV/I
  r16 aes'16( fes''8-- ees''8) |                                  % 75 iv/I
  c''4.\) |                                                       % 76 I
  r16 ees'16( c''8) r8 |                                          % 77 I
  r16 f'16( des''8) r8 |                                          % 78 IV
  r16 f'16( bes'8) r8 |                                           % 79 ii7
  r16 des''16( bes'8 g'8 |                                        % 80 V7
  aes'4.) |                                                       % 81 I
  r8 r16 c''16( ees''8) |                                         % 82 I
  f''4.( |                                                        % 83 IV/I
  fes''4. |                                                       % 84 iv/I
  <aes' c'' ees''>4.)~ |                                          % 85 I
  <aes' c'' ees''>4.\fermata \bar "|." |                          % 86
}

%% ───────────────────────── 왼손 ─────────────────────────
lh = {
  \clef bass
  % ── 도입 1–4
  aes,8 <ees c'>8 <ees c'>8 |                                     % 1  I
  aes,8 <f des'>8 <f des'>8 |                                     % 2  IV/I
  aes,8 <ees c'>8 <ees c'>8 |                                     % 3  I
  ees,8 <g des'>8 <g des'>8 |                                     % 4  V7

  % ── 주제 A 5–20
  aes,8 <ees c'>8 <ees c'>8 |                                     % 5
  c8 <ees aes>8 <ees aes>8 |                                      % 6
  des,8 <f des'>8 <f des'>8 |                                     % 7
  des,8 <f c'>8 <f c'>8 |                                         % 8
  f,8 <aes c'>8 <aes c'>8 |                                       % 9
  bes,8 <aes des'>8 <aes des'>8 |                                 % 10
  ees,8 <g des'>8 <g des'>8 |                                     % 11
  ees,8 <g des'>8 <g bes>8 |                                      % 12
  aes,8 <ees c'>8 <ees c'>8 |                                     % 13
  c8 <g ees'>8 <g ees'>8 |                                        % 14
  f,8 <aes c'>8 <aes c'>8 |                                       % 15
  des,8 <f des'>8 <f des'>8 |                                     % 16
  bes,8 <aes des'>8 <aes des'>8 |                                 % 17
  ees,8 <g des'>8 <g des'>8 |                                     % 18
  aes,8 <ees c'>8 <ees c'>8 |                                     % 19
  aes,8 <ees c'>8 <ees aes>8 |                                    % 20

  % ── 주제 A′ 21–36 (21–27 베이스 순차 하행)
  aes,8 <ees c'>8 <ees c'>8 |                                     % 21
  g,8 <bes ees'>8 <bes ees'>8 |                                   % 22
  f,8 <aes c'>8 <aes c'>8 |                                       % 23
  ees,8 <g c'>8 <g c'>8 |                                         % 24
  des,8 <f c'>8 <f c'>8 |                                         % 25
  c,8 <ees aes>8 <ees aes>8 |                                     % 26
  bes,,8 <des aes>8 <des aes>8 |                                  % 27
  ees,8( bes,8 g8) |                                              % 28
  aes,8 <ees c'>8 <ees c'>8 |                                     % 29
  g,8 <ees c'>8 <ees c'>8 |                                       % 30
  f,8 <aes c'>8 <aes c'>8 |                                       % 31
  des,8 <f des'>8 <f des'>8 |                                     % 32
  bes,8 <aes des'>8 <aes des'>8 |                                 % 33
  ees,8 <g des'>8 <g des'>8 |                                     % 34
  aes,8 <ees c'>8 <ees c'>8 |                                     % 35
  aes,8( ees8 c8) |                                               % 36

  % ── 중간부 B 37–56
  f,8 <aes c'>8 <aes c'>8 |                                       % 37
  ees,8 <f c'>8 <f c'>8 |                                         % 38
  des,8 <f des'>8 <f des'>8 |                                     % 39
  des,8 <fes des'>8 <fes des'>8 |                                 % 40
  c,8 <ees c'>8 <ees c'>8 |                                       % 41
  f,8 <aes c'>8 <aes c'>8 |                                       % 42
  bes,8 <aes des'>8 <aes des'>8 |                                 % 43
  c,8 <e bes>8 <e bes>8 |                                         % 44
  f,8( c8 aes8) |                                                 % 45
  ees,8( g8 c'8) |                                                % 46
  des,8( aes,8 f8) |                                              % 47
  des,8( aes,8 fes8) |                                            % 48
  c8 <ees aes>8 <ees aes>8 |                                      % 49
  bes,8 <aes des'>8 <aes des'>8 |                                 % 50
  ees,8 <g des'>8 <g des'>8 |                                     % 51
  ees,8 <g des'>8 <g bes>8 |                                      % 52
  des,8 <f c'>8 <f c'>8 |                                         % 53
  des,8 <fes c'>8 <fes c'>8 |                                     % 54
  ees,8 <aes c'>8 <aes c'>8 |                                     % 55
  ees,8( bes,8 <g des'>8) |                                       % 56

  % ── 주제 A″ 57–72 (옥타브 베이스로 저음 확장)
  <aes,, aes,>8 <ees c'>8 <ees c'>8 |                             % 57
  <c, c>8 <aes ees'>8 <aes ees'>8 |                               % 58
  <des, des>8 <f des'>8 <f des'>8 |                               % 59
  <des, des>8 <f c'>8 <f c'>8 |                                   % 60
  <f,, f,>8 <aes c'>8 <aes c'>8 |                                 % 61
  <bes,, bes,>8 <aes des'>8 <aes des'>8 |                         % 62
  <ees, ees>8 <g des'>8 <g des'>8 |                               % 63
  <ees, ees>8( bes,8 <g des'>8) |                                 % 64
  <aes,, aes,>8 <ees c'>8 <ees c'>8 |                             % 65
  <c, c>8 <g ees'>8 <g ees'>8 |                                   % 66
  <f,, f,>8 <aes c'>8 <aes c'>8 |                                 % 67
  <des, des>8 <f c'>8 <f c'>8 |                                   % 68
  <bes,, bes,>8 <aes des'>8 <aes des'>8 |                         % 69
  <ees, ees>8 <g des'>8 <g des'>8 |                               % 70
  <aes,, aes,>8 <ees c'>8 <ees c'>8 |                             % 71
  <aes,, aes,>8( ees8 <ees aes>8) |                               % 72

  % ── 코다 73–86 (반주도 점점 성기게)
  aes,8 <ees c'>8 <ees c'>8 |                                     % 73
  aes,8 <f des'>8 <f des'>8 |                                     % 74
  aes,8 <fes des'>8 <fes des'>8 |                                 % 75
  aes,8 <ees c'>8 <ees c'>8 |                                     % 76
  aes,8 <ees c'>8 r8 |                                            % 77
  des,8 <f des'>8 r8 |                                            % 78
  bes,8 <aes des'>8 r8 |                                          % 79
  ees,8 <g des'>8 r8 |                                            % 80
  aes,8 <ees c'>4 |                                               % 81
  aes,8 <ees c'>4 |                                               % 82
  aes,8 <f des'>4 |                                               % 83
  aes,8 <fes des'>4 |                                             % 84
  <aes,, ees,>4.~ |                                               % 85
  <aes,, ees,>4.\fermata \bar "|." |                              % 86
}

%% ─────────────── 강약 (두 보표 사이, MIDI에서는 양손에 적용) ───────────────
dyn = {
  % 1–4
  s8\p s8-\markup \italic "l.h. leggiero" s8 | s4. | s4. | s4. |
  % 5–20 (A): p와 mp 사이의 작은 물결
  s4.\< | s4. | s8 s8\mp s8\> | s4. | s4. | s4. | s4.\p | s4. |
  s4.\< | s4. | s4. | s4.\mp | s4.\> | s4. | s4.\p | s4. |
  % 21–36 (A′)
  s4.\mp | s4. | s8 s8 s8\> | s4. | s4.\p\< | s4. | s8 s8\mp s8\> | s4. |
  s4.\p\< | s4. | s4. | s8 s8\mp s8\> | s4. | s4. | s4.\p | s4. |
  % 37–56 (B)
  s4.\p | s4. | s4.\< | s8 s8\mp s8\> | s4.\p | s4. | s4. | s4. |
  s4.\< | s4. | s4. | s4.\mp | s4.\> | s4. | s4.\p | s4. |
  s4. | s4. | s4. | s4. |
  % 57–72 (A″): p에서 깊은 저음으로 시작, 64마디부터 크레셴도, 68마디 mf 정점
  s4.-\tweak self-alignment-X #LEFT \p | s4. | s4.\< | s8 s8\mp s8\> | s4. | s4. | s4.\p | s4.\< |
  s4. | s4. | s4. | s8 s8\mf s8\> | s4. | s4. | s4.\mp | s4.\> |
  % 73–86 (Coda)
  s4.\p | s4. | s4. | s4. | s4.\dim | s4. | s4. | s4. |
  s4.\pp | s4. | s4.\< | s4.\p\> | s4.\pp | s4. |
}

%% ─────────────── 페달: 마디(화성)마다 교체, 마지막 두 마디는 유지 ───────────────
ped = {
  s4.\sustainOn |
  \repeat unfold 84 { s4.\sustainOff\sustainOn | }
  s4 s16 s16\sustainOff |
}

%% ─────────────── 악보용 템포·표정 문구, 구간 표시 ───────────────
marks = {
  s4.*4 |                                                   % 1–4
  \sectionLabel "A"
  s4.*16 |                                                  % 5–20
  \sectionLabel "A′"
  s4.*16 |                                                  % 21–36
  \section
  \sectionLabel "B"
  s4.^\markup \italic "espressivo" | s4.*17 |               % 37–54
  \once \override TextSpanner.bound-details.left.text = \markup \italic "poco rit."
  s4.\startTextSpan | s4 s8\stopTextSpan |                  % 55–56
  \section
  \sectionLabel "A″"
  s4.^\markup \italic "a tempo, cantabile" | s4.*15 |       % 57–72
  \section
  \sectionLabel "Coda"
  s4.^\markup \italic "tranquillo" | s4.*7 |                % 73–80
  \once \override TextSpanner.bound-details.left.text = \markup \italic "rit."
  s4.\startTextSpan | s4.*4 | s4 s8\stopTextSpan |          % 81–86
}

%% ─────────────── MIDI 전용 템포 지도 ───────────────
tempoMidi = {
  \tempo 8 = 124 s4.*11 |                                   % 1–11
  s4 \tempo 8 = 118 s8 |                                    % 12
  \tempo 8 = 124 s4.*7 |                                    % 13–19
  s4 \tempo 8 = 116 s8 |                                    % 20
  \tempo 8 = 124 s4.*7 |                                    % 21–27
  s4 \tempo 8 = 118 s8 |                                    % 28
  \tempo 8 = 124 s4.*7 |                                    % 29–35
  s4 \tempo 8 = 116 s8 |                                    % 36
  \tempo 8 = 124 s4.*7 |                                    % 37–43
  s4 \tempo 8 = 118 s8 |                                    % 44
  \tempo 8 = 124 s4.*7 |                                    % 45–51
  s4 \tempo 8 = 118 s8 |                                    % 52
  \tempo 8 = 124 s4.*2 |                                    % 53–54
  \tempo 8 = 121 s8 \tempo 8 = 118 s8 \tempo 8 = 115 s8 |   % 55 poco rit.
  \tempo 8 = 112 s8 \tempo 8 = 108 s8 \tempo 8 = 103 s8 |   % 56
  \tempo 8 = 124 s4.*15 |                                   % 57–71 a tempo
  s4 \tempo 8 = 116 s8 |                                    % 72
  \tempo 8 = 122 s4.*8 |                                    % 73–80 tranquillo
  \tempo 8 = 118 s8 \tempo 8 = 115 s8 \tempo 8 = 112 s8 |   % 81 rit.
  \tempo 8 = 109 s8 \tempo 8 = 105 s8 \tempo 8 = 101 s8 |   % 82
  \tempo 8 = 97 s8 \tempo 8 = 93 s8 \tempo 8 = 89 s8 |      % 83
  \tempo 8 = 85 s8 \tempo 8 = 81 s8 \tempo 8 = 77 s8 |      % 84
  \tempo 8 = 72 s4. |                                       % 85
  \tempo 8 = 56 s4. |                                       % 86 페르마타
}

%% ───────────────────────── 악보 ─────────────────────────
\score {
  \new PianoStaff \with { instrumentName = "Piano" } <<
    \new Staff = "upper" << \global \new Voice \rh \new Voice \marks >>
    \new Dynamics \with {
      \override VerticalAxisGroup.nonstaff-relatedstaff-spacing.padding = #1.6
    } \dyn
    \new Staff = "lower" << \global \new Voice \lh >>
    \new Dynamics \with { pedalSustainStyle = #'bracket } \ped
  >>
  \layout {
    \context {
      \Voice
      \override PhrasingSlur.direction = #UP   % 구절 슬러는 항상 위, 작은 음형 슬러와 겹치지 않게
    }
  }
}

%% ───────────────────────── MIDI ─────────────────────────
\score {
  \new PianoStaff <<
    \new Staff = "upper" \with {
      midiInstrument = "acoustic grand"
      dynamicAbsoluteVolumeFunction = #gentle-dynamics
      midiMinimumVolume = #0.12
      midiMaximumVolume = #1.0
    } << \global \rh \dyn \ped \tempoMidi >>
    \new Staff = "lower" \with {
      midiInstrument = "acoustic grand"
      dynamicAbsoluteVolumeFunction = #gentle-dynamics
      midiMinimumVolume = #0.0
      midiMaximumVolume = #0.60
    } << \global \lh \dyn \ped >>
  >>
  \midi {
    \context { \Voice \remove Dynamic_performer }
    \context { \Staff \consists Dynamic_performer }
  }
}
