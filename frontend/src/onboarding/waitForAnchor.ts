// SPDX-License-Identifier: AGPL-3.0-or-later
/** Resolves with the element carrying data-tour="anchor" once it is in the DOM, or null after `timeoutMs`. */
export function waitForAnchor(anchor: string, timeoutMs = 4000, root: ParentNode = document): Promise<Element | null> {
  const selector = `[data-tour="${CSS.escape(anchor)}"]`;
  const found = root.querySelector(selector);
  if (found) return Promise.resolve(found);
  return new Promise((resolve) => {
    const observer = new MutationObserver(() => {
      const el = root.querySelector(selector);
      if (el) { clearTimeout(timer); observer.disconnect(); resolve(el); }
    });
    const timer = setTimeout(() => { observer.disconnect(); resolve(null); }, timeoutMs);
    observer.observe(root === document ? document.body : (root as Node), { childList: true, subtree: true });
  });
}
