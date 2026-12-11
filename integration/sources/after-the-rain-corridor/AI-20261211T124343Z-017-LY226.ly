\version "2.24.4"
\language "nederlands"

\header {
  title = "AI-20261211T124343Z-017-LY224"
  subtitle = \markup \normal-text \override #'(font-name . "AppleMyungjo") "비가 그친 복도"
  tagline = ##f
}

#(set-global-staff-size 20)

\paper {
  #(set-paper-size "a4")
  top-margin = 16\mm
  bottom-margin = 16\mm
  left-margin = 18\mm
  right-margin = 18\mm
  markup-system-spacing.basic-distance = #13
  system-system-spacing.basic-distance = #15
  score-system-spacing.basic-distance = #15
  ragged-last-bottom = ##t
}

global = {
  \key ees \major
  \time 3/4
}

globalLayout = {
  \global
  \tempo "Andante" 4 = 88
  % 도입 (1-4)
  s2.*4 \break
  % 주제 A (5-12)
  s2.*4 \break
  s2.*4 \break
  % 대비 B (13-20)
  s2.*4 \break
  s2.*4 \pageBreak
  % 변형 재현 A' (21-28)
  s2.*4 \break
  s2.*4 \break
  % 코다 (29-36)
  s2.*4 \break
  \override TextSpanner.bound-details.left.text = \markup \italic "rit. "
  \override TextSpanner.dash-period = #2.2
  s2.\startTextSpan
  s2.*2
  s2.\stopTextSpan \bar "|."
}

globalMidi = {
  \global
  \tempo 4 = 88
  s2.*32
  % 33-36마디 짧은 감속 (rit.)
  \tempo 4 = 84 s2.
  \tempo 4 = 78 s2.
  \tempo 4 = 70 s2.
  \tempo 4 = 60 s2.
}

rightHand = {
  \clef treble
  % 1-4: 도입 — Eb(add9) | Bb/D | Cm7 | Ab(add9)
  r4 g'4(^\markup \italic "dolce, legato" bes'4 |
  f''2 d''4) |
  ees''2( c''4 |
  bes'2) r4 |

  % 5-12: 주제 A — Eb | Eb/G | Abmaj7 | Fm7 | Cm/Eb | Ab | Bbsus4-Bb | Eb
  g'4( f'4 g'4 |
  ees''2 bes'4 |
  c''2 g'4 |
  aes'2) r4 |

  g'4( c''4 ees''4 |
  f''4 ees''4 c''4 |
  ees''2 d''4 |
  ees''2) r4 |

  % 13-20: 대비 B — Cm | Cm/Bb | Abmaj7 | Eb/G | Fm7 | Fm/Ab | G7/B | Cm
  c''2( d''8 ees''8 |
  <<
    { \voiceOne g''2) r4 }
    \new Voice { \voiceTwo r4 c''4( bes'4) }
  >> \oneVoice |
  c''4( g''4 ees''4 |
  bes'2) r4 |

  aes'4( c''4 ees''4 |
  <<
    { \voiceOne f''2.) }
    \new Voice { \voiceTwo r4 c''4( aes'4) }
  >> \oneVoice |
  d''2( g''8 f''8 |
  ees''2) r4 |

  % 21-28: 변형 재현 A' — Eb/G | Ab | Fm7 | Bb | Cm7 | Abmaj7 | Bbsus4-Bb | Eb
  r4 g'4( f'8 g'8 |
  ees''2 c''4 |
  f''4 ees''4 c''4 |
  d''2) r4 |

  g''2( bes''4 |
  c'''2 g''8 f''8 |
  ees''2 d''4 |
  ees''2.) |

  % 29-36: 코다 — Ab(add9) | Eb/G | Fm7 | Bbsus4 | Eb/G | Ab | Eb(add9) | Eb
  r4 c''4( bes'4 |
  g'2 bes'4 |
  aes'2 f'4 |
  ees'2) r4 |

  bes'4( ees''4 bes'4 |
  c''2 aes'4) |
  g'4^( f'2 |
  <bes ees' g'>2.) |
}

leftHand = {
  \clef bass
  % 1-4: 도입 — H, R, E, H
  ees4 <bes f'>2 |
  d4 <f bes>4 r4 |
  c4 <g bes>4 ees'4 |
  aes,4 <ees c'>2 |

  % 5-12: 주제 A — S, H, R, E | S, R, H, E
  ees4 bes4 ees'4 |
  g4 <bes ees'>2 |
  aes4 <c' ees'>4 r4 |
  f4 <c' ees'>4 aes4 |

  ees4 g4 c'4 |
  aes,4 <ees c'>4 r4 |
  bes,4 <f bes>2 |
  ees4 <g bes>4 ees'4 |

  % 13-20: 대비 B — H, R, S, H | E, R, H(finger-legato), R
  c4 <g ees'>2 |
  bes,4 <g ees'>4 r4 |
  aes4 c'4 ees'4 |
  g4 <bes ees'>2 |

  f4 <c' ees'>4 aes4 |
  aes4 <c' f'>4 r4 |
  <<
    { \voiceOne r4 <f g>2 }
    \new Voice { \voiceTwo b,2. }
  >> \oneVoice |
  c4 <g c'>4 r4 |

  % 21-28: 변형 재현 A' — H, R, E, H | E, H, S, R
  g4 <bes ees'>2 |
  aes4 <c' ees'>4 r4 |
  f4 <c' ees'>4 aes4 |
  bes,4 <f bes>2 |

  c4 <g ees'>4 bes4 |
  aes,4 <ees c'>2 |
  bes,4 f4 bes4 |
  ees4 g4 r4 |

  % 29-36: 코다 — H, R, E, S | 33마디부터 중간 화음 생략
  aes,4 <ees c'>2 |
  g4 <bes ees'>4 r4 |
  f4 <c' ees'>4 aes4 |
  bes,4 f4 bes4 |

  g2. |
  <<
    { \voiceOne r2 ees4 }
    \new Voice { \voiceTwo aes,2. }
  >> \oneVoice |
  <<
    { \voiceOne r4 bes4 r4 }
    \new Voice { \voiceTwo ees2. }
  >> \oneVoice |
  ees2. |
}

dynamics = {
  % 1-4: 도입 (p)
  s2.\p |
  s2. |
  s2. |
  s2. |

  % 5-12: 주제 A
  s2. |
  s2. |
  s2. |
  s2. |

  s2. |
  s2. |
  s2. |
  s2. |

  % 13-20: 대비 B
  s2. |
  s2. |
  s2. |
  s2. |

  s2. |
  s2. |
  s2. |
  s2. |

  % 21-28: 변형 재현 A' (25-26마디에만 mp)
  s2. |
  s2. |
  s2. |
  s2. |

  s2.\< |
  s2\mp s4\> |
  s2. |
  s2.\p |

  % 29-36: 코다 (p -> pp -> ppp)
  s2. |
  s2. |
  s2.\> |
  s2. |

  s2.\pp |
  s2. |
  s2.\> |
  s2.\ppp |
}

pedal = {
  % 1-4: 도입 (화성 전환에서 얕게 페달 갈이)
  s2.\sustainOn |
  s2\sustainOff\sustainOn s4\sustainOff |
  s2.\sustainOn |
  s2\sustainOff\sustainOn s4\sustainOff |

  % 5-12: 주제 A
  s2.\sustainOn |
  s2.\sustainOff\sustainOn |
  s2\sustainOff\sustainOn s4\sustainOff |
  s2\sustainOn s8 s8\sustainOff |

  s2.\sustainOn |
  s2\sustainOff\sustainOn s4\sustainOff |
  s2\sustainOn s4\sustainOff\sustainOn |
  s2\sustainOff\sustainOn s8 s8\sustainOff |

  % 13-20: 대비 B (19마디 반음 변화 B natural은 흐려지지 않게 페달 해제)
  s2.\sustainOn |
  s2\sustainOff\sustainOn s4\sustainOff |
  s2.\sustainOn |
  s2\sustainOff\sustainOn s4\sustainOff |

  s2.\sustainOn |
  s2\sustainOff\sustainOn s4\sustainOff |
  s2. |
  s2\sustainOn s4\sustainOff |

  % 21-28: 변형 재현 A'
  s2.\sustainOn |
  s2\sustainOff\sustainOn s4\sustainOff |
  s2.\sustainOn |
  s2\sustainOff\sustainOn s4\sustainOff |

  s2.\sustainOn |
  s2.\sustainOff\sustainOn |
  s2\sustainOff\sustainOn s4\sustainOff\sustainOn |
  s2\sustainOff\sustainOn s4\sustainOff |

  % 29-36: 코다 (마지막 두 화음은 페달 없이 명료하게)
  s2.\sustainOn |
  s2\sustainOff\sustainOn s4\sustainOff |
  s2.\sustainOn |
  s2\sustainOff\sustainOn s4\sustainOff |

  s2.\sustainOn |
  s2\sustainOff\sustainOn s4\sustainOff |
  s2. |
  s2. |
}

\score {
  \new PianoStaff \with {
    instrumentName = ""
    pedalSustainStyle = #'bracket
  } <<
    \new Staff = "upper" <<
      \globalLayout
      \rightHand
    >>
    \new Dynamics = "dynamics" \dynamics
    \new Staff = "lower" <<
      \global
      \leftHand
    >>
    \new Dynamics = "pedal" \pedal
  >>
  \layout {
    \context {
      \Score
      \override BarNumber.font-size = #-1
      \override BarNumber.color = #(rgb-color 0.45 0.45 0.45)
    }
    \context {
      \PianoStaff
      \override StaffGrouper.staff-staff-spacing.basic-distance = #10
      \override StaffGrouper.staff-staff-spacing.minimum-distance = #8
    }
    \context {
      \Dynamics
      \override VerticalAxisGroup.nonstaff-relatedstaff-spacing.basic-distance = #5
    }
  }
}

\score {
  \new PianoStaff <<
    \new Staff = "upper" \with {
      midiInstrument = "acoustic grand"
      midiMinimumVolume = #0.14
      midiMaximumVolume = #0.86
    } <<
      \globalMidi
      \rightHand
      \dynamics
      \pedal
    >>
    \new Staff = "lower" \with {
      midiInstrument = "acoustic grand"
      midiMinimumVolume = #0.11
      midiMaximumVolume = #0.68
    } <<
      \globalMidi
      \leftHand
      \dynamics
      \pedal
    >>
  >>
  \midi {
    \context {
      \Staff
      \consists "Dynamic_performer"
      \consists "Piano_pedal_performer"
    }
    \context {
      \Voice
      \remove "Dynamic_performer"
      \remove "Piano_pedal_performer"
    }
  }
}
