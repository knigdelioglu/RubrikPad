/**
 * Copyright 2018 Google Inc. All Rights Reserved.
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *     http://www.apache.org/licenses/LICENSE-2.0
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

// If the loader is already loaded, just stop.
if (!self.define) {
  let registry = {};

  // Used for `eval` and `importScripts` where we can't get script URL by other means.
  // In both cases, it's safe to use a global var because those functions are synchronous.
  let nextDefineUri;

  const singleRequire = (uri, parentUri) => {
    uri = new URL(uri + ".js", parentUri).href;
    return registry[uri] || (
      
        new Promise(resolve => {
          if ("document" in self) {
            const script = document.createElement("script");
            script.src = uri;
            script.onload = resolve;
            document.head.appendChild(script);
          } else {
            nextDefineUri = uri;
            importScripts(uri);
            resolve();
          }
        })
      
      .then(() => {
        let promise = registry[uri];
        if (!promise) {
          throw new Error(`Module ${uri} didn’t register its module`);
        }
        return promise;
      })
    );
  };

  self.define = (depsNames, factory) => {
    const uri = nextDefineUri || ("document" in self ? document.currentScript.src : "") || location.href;
    if (registry[uri]) {
      // Module is already loading or loaded.
      return;
    }
    let exports = {};
    const require = depUri => singleRequire(depUri, uri);
    const specialDeps = {
      module: { uri },
      exports,
      require
    };
    registry[uri] = Promise.all(depsNames.map(
      depName => specialDeps[depName] || require(depName)
    )).then(deps => {
      factory(...deps);
      return exports;
    });
  };
}
define(['./workbox-f0c192c2'], (function (workbox) { 'use strict';

  self.addEventListener('message', event => {
    if (event.data && event.data.type === 'SKIP_WAITING') {
      self.skipWaiting();
    }
  });

  /**
   * The precacheAndRoute() method efficiently caches and responds to
   * requests for URLs in the manifest.
   * See https://goo.gl/S9QRab
   */
  workbox.precacheAndRoute([{
    "url": "index.html",
    "revision": "8283d7d0cfba127b8a4c8ae8eeae47dc"
  }, {
    "url": "icon.svg",
    "revision": "b09813df48fa18c604b5df80ed4f7a8a"
  }, {
    "url": "icon.png",
    "revision": "c5bdc7ad3ef9d245fd06dffe0e3a2cfe"
  }, {
    "url": "favicon.png",
    "revision": "a52e66adf6b0c0059b8a1e1bcbffd6ee"
  }, {
    "url": "assets/zap-CdhQQjRs.js",
    "revision": null
  }, {
    "url": "assets/workbox-window.prod.es5-Bd17z0YL.js",
    "revision": null
  }, {
    "url": "assets/school-a8BnNhKC.js",
    "revision": null
  }, {
    "url": "assets/pdfGenerator-DgDkKcXS.js",
    "revision": null
  }, {
    "url": "assets/ocrWorker-BlrmiE-f.js",
    "revision": null
  }, {
    "url": "assets/index-DWD1aAAL.css",
    "revision": null
  }, {
    "url": "assets/index-Cfq_AZVu.js",
    "revision": null
  }, {
    "url": "assets/history-CZn3OlT1.js",
    "revision": null
  }, {
    "url": "assets/file-spreadsheet-BpQBmINr.js",
    "revision": null
  }, {
    "url": "assets/circle-alert-aE1wlDwS.js",
    "revision": null
  }, {
    "url": "assets/backupFileService-DJLjp1gB.js",
    "revision": null
  }, {
    "url": "assets/academicTermLogic-35bULybw.js",
    "revision": null
  }, {
    "url": "assets/SettingsPanel-DlwSuFuW.js",
    "revision": null
  }, {
    "url": "assets/RubricBuilder-BSwrQOzt.js",
    "revision": null
  }, {
    "url": "assets/ProgressAndReports-D370f-fp.js",
    "revision": null
  }, {
    "url": "assets/MatrixEvaluationView-BBH_M2dk.js",
    "revision": null
  }, {
    "url": "assets/LocalOcrVerificationPanel-CvwrjOJF.js",
    "revision": null
  }, {
    "url": "assets/GroupEvaluationView-BLXNRtlM.js",
    "revision": null
  }, {
    "url": "assets/FastEvaluationView-D5PsWzHY.js",
    "revision": null
  }, {
    "url": "assets/ClassroomManager-CogVdnOm.js",
    "revision": null
  }, {
    "url": "assets/BackupRestoreModal-BhTsXfCC.js",
    "revision": null
  }, {
    "url": "assets/ArchivePanel-BsU7vxZ1.js",
    "revision": null
  }, {
    "url": "assets/aistudio/Ekran_Resmi_2026-12-15_21.00.35_57d238c9.png",
    "revision": null
  }, {
    "url": "assets/aistudio/Ekran_Resmi_2026-10-30_18.43.36_0077a51e.png",
    "revision": null
  }, {
    "url": "assets/aistudio/Ekran_Resmi_2026-10-29_20.44.34_3f619be6.png",
    "revision": null
  }, {
    "url": "assets/aistudio/Ekran_Resmi_2026-10-28_18.29.56_4197ac06.png",
    "revision": null
  }, {
    "url": "assets/aistudio/Ekran_Resmi_2026-10-28_15.54.52_4adfd826.png",
    "revision": null
  }, {
    "url": "assets/aistudio/Ekran_Resmi_2026-10-28_15.00.38_f71a58a8.png",
    "revision": null
  }, {
    "url": "assets/aistudio/Ekran_Resmi_2026-10-28_14.40.08_90a1a60c.png",
    "revision": null
  }, {
    "url": "assets/aistudio/Ekran_Resmi_2026-10-25_16.48.57_cdfd5500.png",
    "revision": null
  }, {
    "url": "favicon.png",
    "revision": "a52e66adf6b0c0059b8a1e1bcbffd6ee"
  }, {
    "url": "icon.png",
    "revision": "c5bdc7ad3ef9d245fd06dffe0e3a2cfe"
  }, {
    "url": "icon.svg",
    "revision": "b09813df48fa18c604b5df80ed4f7a8a"
  }, {
    "url": "manifest.webmanifest",
    "revision": "3175630a39a288d1c9cb3377326a98ec"
  }], {});
  workbox.cleanupOutdatedCaches();
  workbox.registerRoute(new workbox.NavigationRoute(workbox.createHandlerBoundToURL("/index.html")));

}));
