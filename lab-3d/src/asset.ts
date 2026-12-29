declare const __REVISION__: string;

/** Address of a file in lab-3d/public. The revision changes with those files, so nobody keeps an old model or lightmap from cache. */
export const asset = (name: string): string => `${import.meta.env.BASE_URL}${name}?v=${__REVISION__}`;
