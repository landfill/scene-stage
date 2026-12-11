\version "2.24.4"
\language "nederlands"

workSubtitle = "비가 그친 복도"

\header {
  title = "AI-20261211T115034Z-016-LY224"
  subtitle = \markup \normal-text
    \override #'(font-name . "AppleMyungjo") \workSubtitle
  subsubtitle = \markup \normal-text \fontsize #-1
    \override #'(font-name . "AppleMyungjo") "피아노를 위한 작은 왈츠"
  tagline = ##f
}

#(set-global-staff-size 21)
\paper {
  #(set-paper-size "a4")
  top-margin = 15\mm
  bottom-margin = 15\mm
  left-margin = 19\mm
  right-margin = 19\mm
  indent = 0
  ragged-last = ##f
  ragged-last-bottom = ##f
  markup-system-spacing.basic-distance = #15
  system-system-spacing.basic-distance = #23
  system-system-spacing.padding = #7
}

global = { \key ees \major \time 3/4 }
rightMusic = {
  % Introduction, 1–4
  r4\p g'4(_\markup \italic "dolce, legato" f'4 |
  d'2) r4 |
  r4 ees'4( bes'4~ |
  bes'4 c''4) r4 |

  % A, 5–12. The small descent opens out to a sixth across the bar.
  % The question stops on bar 8's downbeat; the answer runs into bar 12.
  bes'4( aes'4 g'4 |
  ees''2 bes'4) |
  c''2( g'4 |
  aes'4) r2 |
  g'2( ees'4 |
  c''2 bes'4 |
  c''4 ees''4\> d''4 |
  ees''2.\pp) |

  % B, 13–20. The left hand answers in the rests in bars 14 and 18.
  r4 g'4(\p ees'4 |
  d'8 ees'8 g'4) r4 |
  c''2( bes'4 |
  g'2) r4 |
  aes'4( g'8 f'8 c''4~ |
  c''4) r2 |
  r4 d''4( b'4 |
  c''2) r4 |

  % A′, 21–28. One beat later, with the descent compressed.
  r4 bes'4( aes'8 g'8 |
  ees''2 c''4) |
  aes'4( g'8 f'8 c''4 |
  bes'2) r4 |
  ees''4(\< g''4 bes''4 |
  c'''4\mp bes''8\> aes''8 g''4 |
  ees''2\p d''4 |
  bes'4 g'4) r4 |

  % Coda, 29–36
  r4 c''4(\pp bes'4~ |
  bes'4 g'2) |
  aes'2( f'4 |
  ees'2) r4 |
  bes'4(^\markup \italic "poco rit." g'4 ees'4 |
  <c' ees'>2) r4 |
  <bes f'>2( g'4 |
  <bes ees' g'>2.\ppp\fermata) \bar "|."
}

% Until bar 32 every bar has a bass on beat 1 and an attack on beat 2.
% Beat 3 alternates between held, rest, and a light single-note answer.
leftMusic = {
  % Introduction
  ees4\p <g bes>2 |            % 1  E♭(add9)
  d4 <f bes>4 r4 |             % 2  B♭/D
  c4 <g bes>2 |                % 3  Cm7
  aes,4 <ees bes>4 r4 |        % 4  A♭(add9)

  % A
  ees4 <g bes>4 r4 |           % 5  E♭
  g4 <bes ees'>2 |             % 6  E♭/G
  aes,4 <ees g>2 |             % 7  A♭maj7
  f4 <aes ees'>4 c'4 |         % 8  Fm7, answering the short question
  ees4 <g c'>2 |               % 9  Cm/E♭
  aes,4 <ees c'>4 r4 |         % 10 A♭
  bes,4 <f ees'>4\> <f d'>4 |  % 11 B♭sus4 – B♭
  ees4\pp <g bes>2 |           % 12 E♭

  % B. The middle voice answers only in bars 14 and 18.
  c4\p <ees g>2 |              % 13 Cm
  bes,4 <ees g>4( c'4) |       % 14 Cm/B♭
  aes,4 <g c'>2 |              % 15 A♭maj7
  g4 <bes ees'>4 r4 |          % 16 E♭/G
  f4 <aes ees'>2 |             % 17 Fm7
  aes4 f'4( c'4) |             % 18 Fm/A♭
  b,4 <g f'>2 |                % 19 G7/B
  c4 <ees g>4 r4 |             % 20 Cm

  % A′
  g4 <bes ees'>4 r4 |          % 21 E♭/G
  aes4 <c' ees'>2 |            % 22 A♭
  f4 <aes ees'>4 r4 |          % 23 Fm7
  bes,4 <f d'>4 r4 |           % 24 B♭
  c4\< <ees bes>2 |            % 25 Cm7
  aes,4\mp <g c'>2\> |         % 26 A♭maj7
  bes,4\p <f ees'>4 d'4 |      % 27 B♭sus4 – B♭
  ees4 <g bes>4 r4 |           % 28 E♭

  % Coda. From bar 33 the middle chords drop out.
  aes,4\pp <ees bes>2 |        % 29 A♭(add9)
  g4 <bes ees'>4 r4 |          % 30 E♭/G
  f4 <aes ees'>2 |             % 31 Fm7
  bes,4 <f bes>4 r4 |          % 32 B♭sus4 (E♭ in the melody)
  g2 r4 |                      % 33 E♭/G
  aes2. |                      % 34 A♭
  ees2 r4 |                    % 35 E♭(add9)
  ees2.\ppp\fermata |          % 36 E♭
}

breaks = {
  \repeat unfold 3 { s2.*4 \break }
  s2.*4 \pageBreak
  \repeat unfold 4 { s2.*4 \break }
  s2.*4
}

% The first two changes give the general pedalling. Later brackets
% specify the chromatic passages and the release of the final chords.
printPedal = {
  \set Staff.pedalSustainStyle = #'bracket
  s2.\sustainOn |
  s2\sustainOff\sustainOn s4\sustainOff |
  s2._\markup \small \italic "simile, sempre leggero" |
  s2.*7 |
  s2\sustainOn s4\sustainOff\sustainOn |
  s2\sustainOff\sustainOn s4\sustainOff |
  s2.*6 |
  s2.\sustainOn |
  s2\sustainOff\sustainOn s4\sustainOff |
  s2.*6 |
  s2\sustainOn s4\sustainOff\sustainOn |
  s2\sustainOff\sustainOn s4\sustainOff |
  s2.*6 |
  s2.\sustainOn |
  s2\sustainOff\sustainOn s8. s16\sustainOff |
}

% The two MIDI staves are separate channels of the same piano.
% Lift just before a change, and leave air in the phrase-end rests.
fullPedal  = { s16 s2\sustainOn s8 s16\sustainOff }
shortPedal = { s16 s4.\sustainOn s16\sustainOff s4 }
splitPedal = { s16 s4.\sustainOn s16\sustainOff s16 s8\sustainOn s16\sustainOff }
playPedal = {
  \fullPedal \shortPedal \fullPedal \shortPedal
  \fullPedal \fullPedal \fullPedal \shortPedal
  \fullPedal \fullPedal \splitPedal \fullPedal
  \fullPedal \shortPedal \fullPedal \shortPedal
  \fullPedal \shortPedal \fullPedal \shortPedal
  \fullPedal \fullPedal \fullPedal \shortPedal
  \fullPedal \fullPedal \splitPedal \shortPedal
  \fullPedal \fullPedal \fullPedal \shortPedal
  \fullPedal \shortPedal \fullPedal \fullPedal
}

playTempo = {
  \mark \markup \concat { "Subtitle: " \workSubtitle }
  \tempo 4 = 88 s2.*32
  \tempo 4 = 84 s2.
  \tempo 4 = 80 s2.
  \tempo 4 = 76 s2.
  % The final chord is a single sustained attack. This value incorporates
  % the fermata without extending the 36-bar form.
  \tempo 4 = 58 s2.
}

% Leave enough space between the soft piano layers for the closing
% pianississimo to sound like a release, even at a fixed playback volume.
#(define (piano-volume dynamic)
   (assoc-get dynamic '(("ppp" . 0.22) ("pp" . 0.36)
                        ("p" . 0.48) ("mp" . 0.59))
              (default-dynamic-absolute-volume dynamic)))

\score {
  \new PianoStaff <<
    \new Staff = "right" <<
      \new Voice { \clef treble \global \tempo "Tempo di valzer" 4 = 88 \rightMusic }
      \new NullVoice { \breaks }
    >>
    \new Staff = "left" \with {
      \override DynamicText.stencil = ##f
      \override Hairpin.stencil = ##f
    } <<
      \new Voice { \clef bass \global \leftMusic }
      \new Voice { \printPedal }
    >>
  >>
  \layout { }
}

\score {
  \new PianoStaff <<
    \new Staff = "right" \with {
      midiInstrument = "acoustic grand"
      midiMinimumVolume = #0.04
      midiMaximumVolume = #0.90
    } <<
      \new Voice { \global \rightMusic }
      \new Voice { \playPedal }
      \new Voice { \playTempo }
    >>
    \new Staff = "left" \with {
      midiInstrument = "acoustic grand"
      midiMinimumVolume = #0.02
      midiMaximumVolume = #0.76
    } <<
      \new Voice { \global \leftMusic }
      \new Voice { \playPedal }
    >>
  >>
  \midi {
    \context {
      \Score
      dynamicAbsoluteVolumeFunction = #piano-volume
    }
  }
}
