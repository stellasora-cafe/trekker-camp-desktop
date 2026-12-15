// SPDX-License-Identifier: Apache-2.0

import { effect, Overlay, signal, View, type JSX, type Placement, type ViewRef } from "nsh";
import { FadeIn } from "./control";
import { colors } from "./theme";

export function Popup(p: {
  trigger: (toggle: () => void) => JSX.Element;
  children: (close: () => void) => JSX.Element;
  width?: number;
  placement?: Placement;
  onVisible?(visible: boolean): void;
}) {
  const open = signal(false);
  if (p.onVisible) effect(() => {
    if (!open()) return;
    p.onVisible?.(true);
    return () => p.onVisible?.(false);
  });
  let anchor!: ViewRef;
  const close = () => open.set(false);
  return (
    <View ref={node => { anchor = node; }}>
      {p.trigger(() => open.update(value => !value))}
      <If when={open()}>
        <Overlay anchor={anchor} placement={p.placement ?? "bottom"} margin={10} offset={6}
          onPressOutside={close} onCancel={close}>
          <FadeIn popup style={{ width: p.width ?? 225, padding: 6, backgroundColor: colors().popup,
            borderRadius: 10, boxShadow: "0 4px 24px rgba(0,0,0,0.2)" }}>
            {p.children(close)}
          </FadeIn>
        </Overlay>
      </If>
    </View>
  );
}
