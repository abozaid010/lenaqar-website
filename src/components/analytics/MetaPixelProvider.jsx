'use client';

import { META_PIXEL, isMetaPixelEnabled } from '@/constants/analytics';
import { useConsent } from '@/hooks/useConsent';
import { isTrackingAllowed } from '@/lib/consent';
import {
  initMetaPixel,
  trackMetaPageView,
  trackMetaViewContent,
} from '@/lib/meta-pixel';
import { usePathname } from 'next/navigation';
import { useEffect, useRef } from 'react';

function pathnameMatchesViewContent(pathname) {
  return META_PIXEL.VIEW_CONTENT_PATHS.some(
    (route) => pathname === route || pathname.startsWith(`${route}/`)
  );
}

export default function MetaPixelProvider({ children }) {
  const pathname = usePathname();
  // Re-runs the effects when the visitor accepts, so the current page is counted.
  const consent = useConsent();
  const lastTrackedPath = useRef(null);

  useEffect(() => {
    if (!isMetaPixelEnabled() || !isTrackingAllowed()) return;
    initMetaPixel();
  }, [consent]);

  useEffect(() => {
    if (!isMetaPixelEnabled() || !isTrackingAllowed() || !pathname) return;
    if (lastTrackedPath.current === pathname) return;
    lastTrackedPath.current = pathname;

    trackMetaPageView();

    if (pathnameMatchesViewContent(pathname)) {
      trackMetaViewContent({ content_name: pathname });
    }
  }, [pathname, consent]);

  return children;
}
