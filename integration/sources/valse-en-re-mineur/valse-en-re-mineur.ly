\version "2.24.0"
% LilyPond 2.24.3에서 컴파일 확인
%
% 〈접어 둔 무도회〉 — 피아노 독주를 위한 서정적 소품 왈츠 (88마디)
%
%   도입   1–4     Dm   pp       두 음짜리 한숨 E–F, 거꾸로 접힌 F–E
%   A      5–20    Dm   p–mp–p   핵심 동기 A–D–F–E (완전4도 – 단3도 – 2도 하행)
%   B      21–36   F    mp       동기의 4도를 긴 음가로 펼침, 베이스 F3→G2 순차 하행
%   A′     37–52   Dm   p–mf     긴 음 아래 내성 응답, 종지 지연
%   C      53–68   D    mp–mf–mp 63마디에서 D6 한 번, 이후 D–C#–B–A–G–F#–E–D 하행
%   A″     69–80   Dm   mp–p     얇아진 반주, 장식 없음
%   코다   81–88   Dm   p–ppp    동기 축소, 도입의 F–E 회상, 9음 E → D

%% ---------- 작품 식별자 ----------
%% 카탈로그 순번이 확인되면 "미배정"만 세 자리 순번으로 바꾸고 다시 컴파일
workID = "AI-20261219T074556Z-미배정-LY224"

#(ly:set-option 'midi-extension "mid")
#(set-global-staff-size 19.5)

\paper {
  #(set-paper-size "a4")
  top-margin = 13\mm
  bottom-margin = 13\mm
  left-margin = 14\mm
  right-margin = 14\mm
  indent = 10\mm
  ragged-last-bottom = ##f
  page-count = #3
  system-count = #15
  system-system-spacing.padding = #3
  markup-system-spacing.padding = #4
}

\header {
  title = \markup \override #'(font-name . "Noto Serif CJK KR Bold") \fontsize #-1 \workID
  subtitle = \markup \override #'(font-name . "Noto Serif CJK KR") "〈접어 둔 무도회〉"
  pdftitle = \workID
  midititle = \workID
  tagline = ##f
}

%% ---------- 도구 ----------
% 선율(위)과 내성(아래)을 독립 Voice로 기보
dual =
#(define-music-function (upper inner) (ly:music? ly:music?)
   #{ << { \voiceOne #upper \oneVoice }
         \new Voice { \voiceTwo \tag #'inner { #inner } } >> #})

% MIDI 전용: 화음과 내성을 선율·저음보다 여리게
#(define (add-velocity! note amount)
   (ly:music-set-property! note 'articulations
     (cons (make-music 'ArticulationEvent 'midi-extra-velocity amount)
           (ly:music-property note 'articulations)))
   note)
#(define (soften-notes! m amount)
   (for-each (lambda (n) (add-velocity! n amount))
             (extract-named-music m 'NoteEvent))
   m)
softChords =
#(define-music-function (m) (ly:music?)
   (music-map
     (lambda (x)
       (if (and (music-is-of-type? x 'event-chord)
                (> (length (extract-named-music x 'NoteEvent)) 1))
           (soften-notes! x -9) x))
     (ly:music-deep-copy m)))
softInner =
#(define-music-function (m) (ly:music?)
   (music-map
     (lambda (x)
       (if (memq 'inner (ly:music-property x 'tags '()))
           (soften-notes! x -11) x))
     (ly:music-deep-copy m)))

% MIDI 전용: pp–mf 사이의 단계 차이를 고르게 벌린 강약 표
#(define (folded-dynamics s)
   (or (assoc-get s '(("ppp" . 0.28) ("pp" . 0.36) ("p" . 0.46)
                      ("mp" . 0.56) ("mp+" . 0.61)
                      ("mf" . 0.65) ("mf+" . 0.74)))
       0.50))

% 헤어핀 끝점: 악보에는 헤어핀만, MIDI에는 도착 음량을 명시해 C부 정점보다 커지지 않게 함
mpPlus = #(make-dynamic-script "mp+")
mfPlus = #(make-dynamic-script "mf+")
toMp = { \tag #'print { s4\! } \tag #'midi { s4\mpPlus } }
toMf = { \tag #'print { s4\! } \tag #'midi { s4\mfPlus } }

%% ---------- 공통 골격: 박자·조성·템포·연습번호 ----------
global = {
  \time 3/4
  \key d \minor
  \tempo "Allegretto cantabile" 4 = 108
  s2.*4 \bar "||"
  \mark \markup \box "A"
  s2.*16 \bar "||"
  \mark \markup \box "B"
  \key f \major
  s2.*16 \bar "||"
  \mark \markup \box "A′"
  \key d \minor
  s2.*16 \bar "||"
  \mark \markup \box "C"
  \key d \major
  s2.*16 \bar "||"
  \mark \markup \box "A″"
  \key d \minor
  s2.*12 \bar "||"
  \tempo "Coda, poco rit." 4 = 100
  s2.*4
  \tempo "poco più lento" 4 = 92
  s2.*2
  \tempo "calando" 4 = 84
  s2.*2 \tag #'midi { s1 }
  \bar "|."
}

%% ---------- 오른손 ----------
rightHand = {
  \clef treble
  % 도입 1–4
  r4 e''4( f'' |
  \dual { d''2) r4 } { r8 a'8( f'4) r4 } |
  r4 f''4( e'' |
  \dual { d''4 cis''4) r4 } { r4 r8 e'8( g'4) } |

  % A 5–12: 질문
  r8 a'8(^\markup \italic "dolce e cantabile" d''4 f''8 e'' |
  d''2 c''4) |
  r8 bes'8( d''4 a''8 g'' |
  f''2) r4 |
  d''4( g''4. f''8 |
  a''4.-- g''8 f''4 |
  g''4 f''8 e'' d''4 |
  cis''2) r4 |
  % A 13–20: 응답
  r8 a'8( d''4 f''8 e'' |
  d''4 c''2) |
  r8 bes'8( d''4 g''8 f'' |
  e''2 d''4) |
  f''4( d''8 f'' \acciaccatura bes''8 a''4-- |
  g''4 e''8 d'' cis''4 |
  d''2.) |
  r4 r8 a'8( bes'4 |

  % B 21–28
  c''2)^\markup \italic "semplice" f''4( |
  e''2 g''4) |
  f''2( a''4 |
  g''4 e''2) |
  d''2( f''4 |
  a''2 g''8 f'') |
  bes''4.( a''8 g''4 |
  e''2) r4 |
  % B 29–36
  c''4( f'' a'' |
  c'''2-- a''4 |
  bes''4. a''8 g''4 |
  f''2 d''4) |
  c''4( a''2-- |
  g''4. f''8 e''4 |
  \dual { d''2. | cis''2.) } { r4 g'2 | r4 r8 e'8( g'4) } |

  % A' 37–44
  r8 a'8(^\markup \italic "espressivo" d''4 f''8 e'' |
  \dual { d''2 c''4) } { r4 f'8( g' a'4) } |
  r8 bes'8( d''4 a''8 g'' |
  \dual { f''2) r4 } { r4 c''8( bes' a'4) } |
  d''4( g'' bes'' |
  \dual { a''2-- f''4) } { r4 d''8( cis'' d''4) } |
  g''4( f''8 e'' d''4 |
  \dual { cis''2) r4 } { r4 g'8( f' e'4) } |
  % A' 45–52
  r8 d''8( f''4 bes''8 a'' |
  \dual { c'''2-- a''4) } { r4 f''8( e'' f''4) } |
  bes''4.( a''8 g''4 |
  \dual { a''2 f''4) } { r4 d''8( e'' d''4) } |
  g''4.( f''8 e''4 |
  \dual { d''2-- cis''4) } { r4 g'8( a' g'4) } |
  d''4( e'' f'' |
  e''2 g''4) |

  % C 53–60
  fis''2(-- g''4 |
  a''2 e''4 |
  \dual { fis''2 d''4 } { r4 b'2 } |
  cis''2) \tuplet 3/2 { a'8(^\markup \italic "leggiero" b' cis'' } |
  d''4 g'' b'' |
  \dual { a''2 fis''4) } { r4 d''8( cis'' d''4) } |
  g''4.( fis''8 d''4 |
  e''2) \tuplet 3/2 { cis''8(^\markup \italic "leggiero" d'' e'' } |
  % C 61–68
  \dual { fis''4 b''2) | a''4( cis'''2 | d'''2-- cis'''4 }
        { r4 d''8( e'' fis''4) | r4 fis''8( g'' a''4) | <g'' b''>2 g''4 } |
  b''4 a''2) |
  g''2( fis''4 |
  e''2. |
  d''2.) |
  \dual { cis''2.-- } { r4 bes'2 } |

  % A'' 69–80
  r8 a'8(^\markup \italic "semplice, come prima" d''4 f''8 e'' |
  d''2 c''4) |
  r8 bes'8( d''4 a''8 g'' |
  f''2) r4 |
  d''4( g''2 |
  a''4 g'' f'' |
  g''4. e''8 d''4 |
  cis''2) r4 |
  r8 bes'8( d''4 g''8 f'' |
  e''2 d''4) |
  f''2( d''4 |
  e''2) r4 |

  % 코다 81–88
  r8 a'8( d''4 f''8 e'' |
  d''2) r4 |
  r8 a'8( d''4) r4 |
  r8 bes'8( d''4) r4 |
  r4 f''4( e'' |
  d''4 cis''2) |
  \dual { e''2.( } { r4 <f' a'>2 } |
  \tag #'print { <f' a' d''>2.)\fermata }
  \tag #'midi { <f' a' d''>2.)~ <f' a' d''>1 }
}

%% ---------- 왼손 ----------
leftHand = {
  \clef bass
  % 도입 1–4
  d4 <f a>2 |
  c4 <f a>4 r |
  bes,4 <f a d'>2 |
  a,4 <e g>2 |

  % A 5–12
  d4 <f a d'> <f a d'> |
  c4 <f a d'> <f a> |
  bes,4 <f a d'> <f a d'> |
  a,4 <f a c'> <f c'> |
  g,4 <g bes d'> <g bes d'> |
  f,4 <f a d'> <a d'> |
  e,4 <g bes d'> <g bes d'> |
  a,4 <g e'> <g cis' e'> |
  % A 13–20
  d4 <f a d'> <a d'> |
  a,4 <f a c'> <f a c'> |
  bes,4 <f bes d'> <f bes d'> |
  g,4 <g bes d'> <g bes e'> |
  a,4 <f a d'> <a d' f'> |
  a,4 <g cis' e'> <g e'> |
  d4 <f a d'> <f a d'> |
  d4 <f a d'> <f a> |

  % B 21–28
  f4 <a c'> <a c' f'> |
  e4 <g c'> <g c' e'> |
  d4 <f a d'> <a d' f'> |
  c4 <a c' e'> <a e'>8 c' |
  bes,4 <f bes d'> <f bes d'> |
  a,4 <f a c'> <a c' f'> |
  g,4 <f bes d'> <f bes d'> |
  c4 <g bes e'> <g bes>8 e' |
  % B 29–36
  f,4 <f a c'> <a c' f'> |
  a,4 <f a c'> <a c' f'> |
  bes,4 <f bes d'> <bes d' f'> |
  b,4 <f aes d'> <f aes>8 d' |
  c4 <f a c'> <f a c'> |
  c4 <g bes e'> <g bes> |
  a,4 <g a e'> <g e'> |
  a,4 <g e'> <e g> |

  % A' 37–44
  d4 <a d'> <f a d'> |
  c4 <f a d'> <a d'> |
  bes,4 <f a> <f a d'> |
  a,4 <f c'> <f a c'> |
  g,4 <bes d'> <g bes d'> |
  f,4 <f a d'> <a d' f'> |
  e,4 <g bes d'> <bes d' g'> |
  a,4 <g e'> <g cis' e'> |
  % A' 45–52
  bes,4 <f bes d'> <bes d' f'> |
  a,4 <f a c'> <a c' f'> |
  g,4 <g bes d'> <bes d' g'> |
  f,4 <f a d'> <a d' f'> |
  e,4 <g bes d'> <g bes d'> |
  a,4 <g a e'> <g e'> |
  d4 <f a d'> <a d'> |
  a,4 <g cis' e'> <g a cis'> |

  % C 53–60
  d4 <a d' fis'> <a d' fis'> |
  cis4 <a cis' e'> <a cis' e'> |
  b,4 <fis b d'> <fis b d'> |
  a,4 <fis a cis'> <fis a cis'> |
  g,4 <g b d'> <g b d'> |
  fis,4 <fis a d'> <a d' fis'> |
  e,4 <g b d'> <g b e'> |
  a,4 <g cis' e'> <g a cis'> |
  % C 61–68
  b,4 <fis b d'> <b d' fis'> |
  a,4 <a cis' fis'> <a cis' fis'> |
  g,4 <b d' g'> <b d' g'> |
  fis,4 <a d' fis'> <fis a d'> |
  e,4 <g b d'> <g b> |
  a,4 <g cis'> <g cis'> |
  d4 <fis a d'> <fis a> |
  a,4 <g e'> <g e'> |

  % A'' 69–80
  d4 <a d'> <a d'> |
  c4 <a d'> <f a> |
  bes,4 <a d'> <a d'> |
  a,4 <a c'> <f c'> |
  g,4 <bes d'> <bes d'> |
  f,4 <a d'> <a d'> |
  e,4 <bes d'> <g bes> |
  a,4 <g e'> <e g> |
  bes,4 <f d'> <f bes> |
  g,4 <g bes> <bes e'> |
  a,4 <a d'> <f a> |
  a,4 <g cis'> <g cis'> |

  % 코다 81–88
  d4 <f a> <f a> |
  g,4 <bes e'>2 |
  f,4 <a d'> r |
  e,4 <g d'> r |
  a,4 <a d'> r |
  a,4 <e g> r |
  d,4 <a d'>2 |
  \tag #'print { <d, a,>2.\fermata }
  \tag #'midi { <d, a,>2.~ <d, a,>1 }
}

%% ---------- 강약 ----------
dynamicsLine = {
  % 1–4
  s2.\pp | s | s | s |
  % 5–20
  s4\p s2-\markup \italic "accomp. leggiero" | s2. | s | s | s2.\< | s2\mp s4\> | s2. | s2.\p |
  s2. | s | s2.\< | s | s2.\mp | s2.\> | s2.\p | s |
  % 21–36
  s2.\mp | s | s | s | s2.\< | s2 \toMp | s2.\> | s4 s2\mp |
  s2.\< | \toMp s2 | s2. | s | s | s2.\> | s | s2 s4\p |
  % 37–52
  s2.\p | s | s | s | s2.\< | s2.\mp | s2.\> | s2 s4\p |
  s2.\mp | s | s2.\< | s | s2.\mf | s | s2.\> | s |
  % 53–68
  s2.\mp | s | s | s | s2.\< | \toMp s2 | s2. | s2.\< |
  s2.\mf | s2.\< | \toMf s2 | s2.\> | s2.\mp | s | s2.\> | \tag #'print { s4 s2\! } \tag #'midi { s2.\p } |
  % 69–80
  s2.\mp | s | s | s | s | s | s2.\> | s |
  s2.\p | s | s | s |
  % 81–88
  s2.\p | s | s2.\> | s | s2.\pp | s | s2.\> | s2.\ppp | \tag #'midi { s1 }
}

%% ---------- 페달: 마디(화성)마다 새로 밟고, 셋째 박 또는 그 뒤에서 뗌 ----------
pA = { s8*5\sustainOn s8\sustainOff }   % 기본: 마지막 8분에서 뗌
pB = { s2\sustainOn s4\sustainOff }     % 짧게: 반음계·감7·쉼표가 있는 마디
pedalLine = {
  \pA \pB \pA \pA                                 % 1–4
  \pA \pA \pA \pB  \pA \pA \pB \pA                % 5–12
  \pA \pA \pA \pA  \pA \pB \pA \pB                % 13–20
  \pA \pA \pA \pA  \pA \pA \pA \pB                % 21–28
  \pA \pA \pA \pB  \pA \pB \pA \pB                % 29–36
  \pA \pA \pA \pA  \pA \pA \pB \pA                % 37–44
  \pA \pA \pA \pA  \pB \pA \pB \pA                % 45–52
  \pA \pA \pA \pA  \pA \pA \pB \pA                % 53–60
  \pA \pA \pA \pA  \pA \pA \pA \pB                % 61–68
  \pA \pA \pA \pB  \pA \pA \pB \pB                % 69–76
  \pA \pA \pA \pB                                 % 77–80
  \pA \pB \pB \pB  \pB \pB \pA                    % 81–87
  \tag #'print { \pA }                           % 88
  \tag #'midi { s2.\sustainOn s2.. s8\sustainOff }
}

%% ---------- 악보 ----------
\score {
  \keepWithTag #'(print inner)
  \new PianoStaff \with { instrumentName = "Piano" } <<
    \new Staff = "right" << \global \new Voice = "melody" \rightHand >>
    \new Dynamics \with {
      \override VerticalAxisGroup.nonstaff-relatedstaff-spacing.padding = #1.2
    } \dynamicsLine
    \new Staff = "left" << \global \new Voice = "accomp" \leftHand >>
    \new Dynamics \with { pedalSustainStyle = #'bracket } \pedalLine
  >>
  \layout {
    \context {
      \Score
      \override RehearsalMark.self-alignment-X = #LEFT
      \override RehearsalMark.font-size = #0
      \override MetronomeMark.padding = #1.5
    }
    \context { \Staff \override TimeSignature.style = #'numbered }
  }
}

%% ---------- MIDI: 악보와 같은 음, 끝 페르마타만 4박(♩=84, 약 2.9초) 추가 유지 ----------
\score {
  \keepWithTag #'(midi inner)
  <<
    \new Staff \with {
      midiInstrument = "acoustic grand"
      midiMinimumVolume = #0.0
      midiMaximumVolume = #1.0
    } << \global \new Voice \softInner \rightHand \dynamicsLine \pedalLine >>
    \new Staff \with {
      midiInstrument = "acoustic grand"
      midiMinimumVolume = #0.0
      midiMaximumVolume = #0.86
    } << \global \new Voice \softChords \leftHand \dynamicsLine \pedalLine >>
  >>
  \midi {
    \context {
      \Staff
      \consists "Dynamic_performer"
      dynamicAbsoluteVolumeFunction = #folded-dynamics
    }
    \context { \Voice \remove "Dynamic_performer" }
  }
}
