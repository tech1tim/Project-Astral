// Git FS -- lightning-fs virtual filesystem backed by IndexedDB.
// Used by isomorphic-git to store cloned repositories.
// Single shared instance across the app.

import FS from "@isomorphic-git/lightning-fs";

export const fs = new FS("astral-git-fs");
