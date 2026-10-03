// SPDX-License-Identifier: AGPL-3.0-or-later
/** Loads Driver.js and its stylesheet on demand: a separate chunk, absent from the main bundle until a tour runs. */
export async function loadDriver() {
  const [mod] = await Promise.all([import('driver.js'), import('driver.js/dist/driver.css')]);
  return mod.driver;
}
