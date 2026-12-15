// SPDX-License-Identifier: Apache-2.0

import { cleanup, mount } from "nsh";
import { Window } from "nsh/desktop";
import { createApplication } from "./src/app/controller";
import { CampView } from "./src/features/CampView";
import { pageTitle } from "./src/features/Browse";

export function Phoenix() {
  const app = createApplication(pageTitle);
  cleanup(app.dispose);
  return (
    <Window id="main" title="旅人营地 Phoenix" frame="none"
      defaultSize={{ width: 1440, height: 900 }} minSize={{ width: 720, height: 540 }}
      restoreBounds closeOnPress={false} onClosePress={app.close}>
      <CampView app={app.model} />
    </Window>
  );
}

mount(Phoenix);
