/**
 * Portal integration layer.
 *
 * One build serves three targets:
 *   - Poki      (PokiSDK)
 *   - CrazyGames (CrazyGames SDK v3)
 *   - Standalone / GitHub Pages (no SDK at all)
 *
 * Every call is optional and failure-tolerant: if the SDK is missing, blocked
 * by an ad blocker, or throws, the game keeps playing. That is a hard
 * requirement on both portals.
 */

type PortalId = 'poki' | 'crazygames' | 'none';

declare global {
  interface Window {
    PokiSDK?: {
      init?: () => Promise<void>;
      gameLoadingFinished?: () => void;
      gameplayStart?: () => void;
      gameplayStop?: () => void;
      commercialBreak?: () => Promise<void>;
      rewardedBreak?: () => Promise<boolean>;
      setDebug?: (v: boolean) => void;
    };
    CrazyGames?: {
      SDK?: {
        init?: () => Promise<void>;
        game?: {
          loadingStart?: () => void;
          loadingStop?: () => void;
          gameplayStart?: () => void;
          gameplayStop?: () => void;
          happytime?: () => void;
        };
        ad?: {
          requestAd?: (
            type: 'midgame' | 'rewarded',
            callbacks?: { adFinished?: () => void; adError?: (e: unknown) => void },
          ) => void;
        };
      };
    };
  }
}

function detect(): PortalId {
  try {
    const forced = new URLSearchParams(window.location.search).get('portal');
    if (forced === 'poki' || forced === 'crazygames' || forced === 'none') return forced;
  } catch {
    /* ignore */
  }
  if (window.PokiSDK && typeof window.PokiSDK.init === 'function') return 'poki';
  if (window.CrazyGames?.SDK) return 'crazygames';
  return 'none';
}

const id = detect();
let started = false;

export const Portal = {
  id,

  /** Never rejects. The game must boot even if the SDK misbehaves. */
  async init(): Promise<void> {
    try {
      if (id === 'poki') {
        window.PokiSDK?.setDebug?.(false);
        await Promise.race([
          window.PokiSDK?.init?.() ?? Promise.resolve(),
          new Promise((r) => setTimeout(r, 3000)),
        ]);
      } else if (id === 'crazygames') {
        await Promise.race([
          window.CrazyGames?.SDK?.init?.() ?? Promise.resolve(),
          new Promise((r) => setTimeout(r, 3000)),
        ]);
        window.CrazyGames?.SDK?.game?.loadingStart?.();
      }
    } catch (err) {
      console.warn('[portal] init failed, continuing without SDK', err);
    }
  },

  loadingFinished(): void {
    try {
      if (id === 'poki') window.PokiSDK?.gameLoadingFinished?.();
      else if (id === 'crazygames') window.CrazyGames?.SDK?.game?.loadingStop?.();
    } catch {
      /* ignore */
    }
  },

  gameplayStart(): void {
    if (started) return;
    started = true;
    try {
      if (id === 'poki') window.PokiSDK?.gameplayStart?.();
      else if (id === 'crazygames') window.CrazyGames?.SDK?.game?.gameplayStart?.();
    } catch {
      /* ignore */
    }
  },

  gameplayStop(): void {
    if (!started) return;
    started = false;
    try {
      if (id === 'poki') window.PokiSDK?.gameplayStop?.();
      else if (id === 'crazygames') window.CrazyGames?.SDK?.game?.gameplayStop?.();
    } catch {
      /* ignore */
    }
  },

  /** Best moment for an interstitial: after a run ends. */
  commercialBreak(): Promise<void> {
    return new Promise((resolve) => {
      const done = () => resolve();
      if (id === 'poki') {
        try {
          window.PokiSDK?.commercialBreak?.()?.then(done).catch(done);
          setTimeout(done, 12000);
        } catch {
          done();
        }
      } else if (id === 'crazygames') {
        try {
          window.CrazyGames?.SDK?.ad?.requestAd?.('midgame', {
            adFinished: done,
            adError: done,
          });
          setTimeout(done, 12000);
        } catch {
          done();
        }
      } else {
        // GitHub Pages: no ads, never delay the player
        setTimeout(done, 0);
      }
    });
  },

  happytime(): void {
    try {
      if (id === 'crazygames') window.CrazyGames?.SDK?.game?.happytime?.();
    } catch {
      /* ignore */
    }
  },
};
