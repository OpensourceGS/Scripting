/**
 * Subtle Apple-like Core Haptics feedback helpers.
 * Gracefully no-ops on devices or environments without haptics support.
 */
export const LedgerHaptics = {
  /** Crisp light tap for category pills & subtle interactions */
  tap() {
    try {
      if (typeof Haptics !== "undefined" && Haptics.supportsHaptics) {
        void Haptics.transient(0.45, 0.7)
      }
    } catch {
      // ignore
    }
  },

  /** Satisfying double-pulse when a bill is saved into SQLite */
  saved() {
    try {
      if (typeof Haptics !== "undefined" && Haptics.supportsHaptics) {
        const engine = new HapticEngine()
        const pattern = new HapticPattern([
          new HapticEvent(
            "hapticTransient",
            [
              new HapticEventParameter("hapticIntensity", 0.7),
              new HapticEventParameter("hapticSharpness", 0.6)
            ],
            0
          ),
          new HapticEvent(
            "hapticTransient",
            [
              new HapticEventParameter("hapticIntensity", 0.95),
              new HapticEventParameter("hapticSharpness", 0.85)
            ],
            0.09
          )
        ])
        engine.start()
        const player = engine.makePlayer(pattern)
        player.start()
        setTimeout(() => {
          try {
            engine.dispose()
          } catch {
            // ignore
          }
        }, 400)
      }
    } catch {
      // ignore
    }
  },

  /** Soft gentle wave when voice capture begins */
  voiceStart() {
    try {
      if (typeof Haptics !== "undefined" && Haptics.supportsHaptics) {
        void Haptics.continuous(0.35, 0.35, 0.14)
      }
    } catch {
      // ignore
    }
  }
}
