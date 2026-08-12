declare module 'pagedjs';
// Imported directly (bypassing pagedjs's package.json `exports` map — see the
// comment in PagedPdfPreview.tsx for why) to get the pre-bundled, dependency-free
// ESM build instead of the raw source that pulls in a circular-require CJS chain.
declare module 'pagedjs/dist/paged.esm.js';