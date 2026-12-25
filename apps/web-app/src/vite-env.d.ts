/// <reference types="vite/client" />

// Pictures resized by the build (vite-imagetools).
declare module '*&as=img' {
  const picture: import('./components/image').Picture;
  export default picture;
}
