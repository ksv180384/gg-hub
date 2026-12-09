import fragmentSource from './campfire.frag?raw';
import { HOME_HERO_MOBILE_IMAGE_PATH } from '@/seo/homePageSeo';

const vertexSource = `
  attribute vec2 position;
  varying vec2 uv;
  void main() {
    uv = position * vec2(0.5, -0.5) + 0.5;
    gl_Position = vec4(position, 0.0, 1.0);
  }
`;

// Crops in source pixels include the fire bed, the tripod and the air for sparks.
const wide = {
  crop: { x: 875, y: 280, width: 248, height: 272 },
  embers: { src: '/assets/images/guild-camp-embers.webp', x: 823, y: 237 },
};
const close = {
  crop: { x: 308, y: 173, width: 140, height: 182 },
  embers: { src: '/assets/images/guild-camp-mobile-embers.webp', x: 265, y: 143 },
};

export function campfireArtwork(image: HTMLImageElement) {
  return new URL(image.currentSrc).pathname === HOME_HERO_MOBILE_IMAGE_PATH ? close : wide;
}

function compile(gl: WebGLRenderingContext, type: number, source: string) {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return shader;
  gl.deleteShader(shader);
  return null;
}

export function createCampfireRenderer(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext('webgl', {
    alpha: true,
    premultipliedAlpha: true,
    antialias: false,
    depth: false,
    stencil: false,
    powerPreference: 'low-power',
  });
  if (!gl) return null;

  const program = gl.createProgram();
  const vertex = compile(gl, gl.VERTEX_SHADER, vertexSource);
  const fragment = compile(gl, gl.FRAGMENT_SHADER, fragmentSource);
  if (program && vertex && fragment) {
    gl.attachShader(program, vertex);
    gl.attachShader(program, fragment);
    gl.linkProgram(program);
  }
  gl.deleteShader(vertex);
  gl.deleteShader(fragment);
  if (!program || !gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program);
    return null;
  }

  const buffer = gl.createBuffer();
  const texture = gl.createTexture();
  const dispose = () => {
    gl.deleteTexture(texture);
    gl.deleteBuffer(buffer);
    gl.deleteProgram(program);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  };
  if (!buffer || !texture) {
    dispose();
    return null;
  }
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const position = gl.getAttribLocation(program, 'position');
  gl.enableVertexAttribArray(position);
  gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.uniform1i(gl.getUniformLocation(program, 'uPainting'), 0);
  const time = gl.getUniformLocation(program, 'uTime');
  let uploadedSource = '';

  return {
    resize(image: HTMLImageElement, bed: HTMLImageElement) {
      const { currentSrc, naturalWidth, naturalHeight } = image;
      const { crop, embers } = campfireArtwork(image);
      if (uploadedSource !== currentSrc) {
        const patch = document.createElement('canvas');
        patch.width = crop.width;
        patch.height = crop.height;
        const ctx = patch.getContext('2d');
        if (!ctx) return false;
        ctx.drawImage(image, crop.x, crop.y, crop.width, crop.height, 0, 0, crop.width, crop.height);
        ctx.drawImage(bed, embers.x - crop.x, embers.y - crop.y);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, patch);
        canvas.style.left = `${100 * crop.x / naturalWidth}%`;
        canvas.style.top = `${100 * crop.y / naturalHeight}%`;
        canvas.style.width = `${100 * crop.width / naturalWidth}%`;
        canvas.style.height = `${100 * crop.height / naturalHeight}%`;
        uploadedSource = currentSrc;
      }
      const bounds = image.getBoundingClientRect();
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      const width = Math.max(1, Math.round(bounds.width * crop.width / naturalWidth * ratio));
      const height = Math.max(1, Math.round(bounds.height * crop.height / naturalHeight * ratio));
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      gl.viewport(0, 0, width, height);
      return true;
    },
    draw(seconds: number) {
      gl.uniform1f(time, seconds);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    dispose,
  };
}
