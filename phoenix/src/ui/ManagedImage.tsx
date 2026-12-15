// SPDX-License-Identifier: Apache-2.0

import { cleanup, computed, effect, Image, split, type ImageProps } from "nsh";
import { imageActive, imageFailed, imageLoaded, imageMounted, MediaActive, mediaHidden } from "./media";

/** Preserve the host's geometry and copy text while a retained page is hidden.
 * Removing both sources cancels NSH's load tickets, leases and animation timer. */
export function ManagedImage(props: ImageProps) {
  const [image, rest] = split(props, ["src", "placeholder", "onLoad", "onError"] as const);
  const active = MediaActive();
  const enabled = () => !mediaHidden() && active();
  const src = computed(() => enabled() ? image.src : undefined);
  cleanup(imageMounted());
  effect(() => {
    if (src()) return imageActive();
  });
  return (
    <Image {...rest} src={src()} placeholder={enabled() ? image.placeholder : undefined}
      onLoad={event => { imageLoaded(); image.onLoad?.(event); }}
      onError={event => { imageFailed(); image.onError?.(event); }} />
  );
}
