export type AppPlatform = "desktop" | "mobile";
export type DesktopDensity = "compact" | "standard" | "wide";
export type MobileDensity = "phone-compact" | "phone-standard" | "tablet-portrait";

export interface PlatformInput {
  width: number;
  height: number;
  isTouchPrimary: boolean;
  isStandaloneApp: boolean;
  forcedPlatform?: AppPlatform | null;
  previousPlatform?: AppPlatform | null;
  screenIsPortrait?: boolean | null;
}

export interface PlatformSnapshot {
  platform: AppPlatform;
  density: DesktopDensity | MobileDensity;
  isTouchPrimary: boolean;
  viewportWidth: number;
  viewportHeight: number;
  isPortrait: boolean;
  isStandaloneApp: boolean;
}

// Classify active display platform and density deterministically
export function classifyPlatform(input: PlatformInput): PlatformSnapshot {
  const {
    width,
    height,
    isTouchPrimary,
    isStandaloneApp,
    forcedPlatform,
    previousPlatform,
    screenIsPortrait = null,
  } = input;
  const isPortrait =
    isTouchPrimary && screenIsPortrait === true ? true : height >= width;
  const shortSide = Math.min(width, height);
  const isPhoneTouch = isTouchPrimary && shortSide <= 540;
  const isTabletTouch = isTouchPrimary && shortSide > 540;

  let platform: AppPlatform;
  if (forcedPlatform) {
    platform = forcedPlatform;
  } else if (isStandaloneApp || isPhoneTouch) {
    platform = "mobile";
  } else if (isTabletTouch) {
    platform = isPortrait || width < 960 ? "mobile" : "desktop";
  } else {
    // Pointer-fine desktop with 24px hysteresis around 768px
    const threshold = previousPlatform === "mobile" ? 792 : 768;
    platform = width < threshold ? "mobile" : "desktop";
  }

  let density: DesktopDensity | MobileDensity;
  if (platform === "mobile") {
    if (width >= 641 && isPortrait) {
      density = "tablet-portrait";
    } else if (width <= 430 || height <= 700) {
      density = "phone-compact";
    } else {
      density = "phone-standard";
    }
  } else {
    if (width >= 2100 && height >= 1100) {
      density = "wide";
    } else if (width <= 1400 || height <= 820) {
      density = "compact";
    } else {
      density = "standard";
    }
  }

  return {
    platform,
    density,
    isTouchPrimary,
    viewportWidth: width,
    viewportHeight: height,
    isPortrait,
    isStandaloneApp,
  };
}
