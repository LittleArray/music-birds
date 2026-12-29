import { reactive, ref } from 'vue';
import { PREP_SECONDS } from '../../game/constants';
import { t } from '../../i18n';
import type { OverlayState } from '../../game/types';

export function useGameOverlay() {
  const countdownNum = ref(PREP_SECONDS);
  const countdownVisible = ref(false);

  const toastText = ref('');
  const toastVisible = ref(false);

  const bloomActive = ref(false);
  const bloomKey = ref(0);

  const overlay = reactive<OverlayState>({
    visible: true,
    title: 'Music Birds',
    tip: '',
    buttonText: t('common.start'),
  });
  const overlayLockSec = ref(0);

  let overlayLockTimer = 0;
  let toastTimer = 0;
  let bloomTimer = 0;

  function clearOverlayLock(): void {
    window.clearInterval(overlayLockTimer);
    overlayLockTimer = 0;
    overlayLockSec.value = 0;
  }

  function startOverlayLock(seconds = 3): void {
    clearOverlayLock();
    overlayLockSec.value = seconds;
    overlayLockTimer = window.setInterval(() => {
      if (overlayLockSec.value <= 1) {
        clearOverlayLock();
      } else {
        overlayLockSec.value -= 1;
      }
    }, 1000);
  }

  function showOverlay(title: string, tip: string, buttonText: string, lockSeconds = 0): void {
    overlay.title = title;
    overlay.tip = tip;
    overlay.buttonText = buttonText;
    overlay.visible = true;
    countdownVisible.value = false;
    if (lockSeconds > 0) {
      startOverlayLock(lockSeconds);
    } else {
      clearOverlayLock();
    }
  }

  function hideOverlay(): void {
    overlay.visible = false;
    clearOverlayLock();
  }

  function showToast(text: string): void {
    toastText.value = text;
    toastVisible.value = true;
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => {
      toastVisible.value = false;
    }, 2200);
  }

  function pulseBloom(): void {
    bloomKey.value += 1;
    bloomActive.value = true;
    window.clearTimeout(bloomTimer);
    bloomTimer = window.setTimeout(() => {
      bloomActive.value = false;
    }, 520);
  }

  function disposeOverlayTimers(): void {
    window.clearTimeout(toastTimer);
    window.clearTimeout(bloomTimer);
    clearOverlayLock();
  }

  return {
    countdownNum,
    countdownVisible,
    toastText,
    toastVisible,
    bloomActive,
    bloomKey,
    overlay,
    overlayLockSec,
    showOverlay,
    hideOverlay,
    showToast,
    pulseBloom,
    disposeOverlayTimers,
  };
}
