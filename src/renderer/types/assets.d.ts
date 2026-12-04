declare module '*.png' {
  const url: string;
  export default url;
}
declare module '*.ttf' {
  const url: string;
  export default url;
}
declare module '*.otf' {
  const url: string;
  export default url;
}
declare module '*.woff' {
  const url: string;
  export default url;
}
declare module '*.woff2' {
  const url: string;
  export default url;
}
declare module 'bidi-js' {
  export interface BidiApi {
    getEmbeddingLevels: (text: string, direction?: 'ltr' | 'rtl' | 'auto') => any;
    getReorderSegments: (text: string, levels: any) => [number, number][];
    getReorderedString: (text: string, levels: any) => string;
    getReorderedIndices: (text: string, levels: any) => number[];
    getBidiCharType: (ch: string) => number;
  }
  export default function bidiFactory(): BidiApi;
}
