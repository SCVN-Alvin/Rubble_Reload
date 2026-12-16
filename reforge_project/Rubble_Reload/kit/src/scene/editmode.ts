// Edit mode (?edit on the dev server; src/editor). A build-time constant false in production: import.meta.env.DEV is
// replaced by false, so every branch on EDIT and the editor's dynamic import disappear from the shipped file.
export const EDIT = import.meta.env.DEV && new URLSearchParams(location.search).has("edit");
// The option the dev server's data is replaced by (?option=<name>, D-081 step 4): a named copy of the data files under
// assets/options/. Null in production, like EDIT, so nothing that reads it ships.
export const OPTION = import.meta.env.DEV ? new URLSearchParams(location.search).get("option") : null;
// The A/B variant the dev server's config is changed by (?variant=<id>, build/variants.mjs): the approved playable with
// that variant's values set before anything reads them (scene/variant.ts). Null in production: a shipped variant has
// its values built in (PK_VARIANT), nothing reads the address.
export const VARIANT = import.meta.env.DEV ? new URLSearchParams(location.search).get("variant") : null;
