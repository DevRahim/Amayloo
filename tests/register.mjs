// Redirects imports of "@netlify/blobs" to the local in-memory shim.
export async function resolve(specifier, context, next) {
  if (specifier === "@netlify/blobs") {
    return { url: new URL("./blobs-shim.mjs", import.meta.url).href, shortCircuit: true };
  }
  return next(specifier, context);
}
