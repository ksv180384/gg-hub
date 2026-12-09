precision highp float;

uniform sampler2D uPainting;
uniform float uTime;
varying vec2 uv;

float hash(vec2 p) {
  vec3 v = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  v += dot(v, v.yzx + 33.33);
  return fract((v.x + v.y) * v.z);
}

float noise(vec2 p) {
  vec2 cell = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash(cell), hash(cell + vec2(1.0, 0.0)), f.x),
    mix(hash(cell + vec2(0.0, 1.0)), hash(cell + 1.0), f.x),
    f.y
  );
}

float turbulence(vec2 p) {
  return 0.56 * noise(p) + 0.29 * noise(p * 2.11 + 7.1) + 0.15 * noise(p * 4.37 + 3.2);
}

// Each root feeds a separate ribbon. Eddies travel from its foot to its tip.
float ribbon(vec2 p, float root, float width, float height, float seed, float flow) {
  float t = uTime * (1.0 + seed * 0.035);
  float rise = p.y / height;
  float sway = (noise(vec2(rise * 2.7 - t * 1.5, seed)) - 0.5) * 0.17 * rise;
  float axis = root + sway + (flow - 0.5) * (0.03 + 0.13 * rise);
  float breath = noise(vec2(seed, t * 1.8)) - 0.5;
  float taper = 1.0 - rise + breath * 0.42;
  float neck = noise(vec2(rise * 5.2 - t * 2.4, seed + 9.0)) - 0.5;
  return taper - abs(p.x - axis) / width + neck * clamp(rise, 0.0, 1.0) * 0.47;
}

float sparks(vec2 p) {
  float light = 0.0;
  for (int i = 0; i < 6; i++) {
    float seed = float(i) + 2.0;
    float clock = uTime * (0.42 + seed * 0.023) + seed * 0.37;
    float age = fract(clock);
    vec2 cycle = vec2(seed, floor(clock));
    float x = (hash(cycle) - 0.5) * 0.30;
    x += age * (0.06 + 0.035 * sin(age * 8.0 + seed));
    float y = 0.16 + age * (0.34 + 0.21 * hash(cycle + 3.4));
    vec2 d = (p - vec2(x, y)) / vec2(0.0038, 0.007);
    light += exp(-dot(d, d)) * sin(age * 3.14159);
  }
  return light;
}

void main() {
  vec2 p = vec2(uv.x - 0.49, 0.82 - uv.y);
  float flow = turbulence(vec2(p.x * 9.0, p.y * 6.0 - uTime * 2.4));
  float grain = turbulence(vec2(p.x * 23.0 + flow * 1.8, p.y * 11.0 - uTime * 3.8));
  vec3 paint = texture2D(uPainting, uv).rgb;

  float fuel = max(ribbon(p, -0.105, 0.093, 0.33, 2.0, flow),
                   ribbon(p, -0.018, 0.122, 0.48, 5.0, flow));
  fuel = max(fuel, ribbon(p, 0.077, 0.090, 0.39, 8.0, flow));
  fuel = max(fuel, ribbon(p, 0.152, 0.055, 0.23, 12.0, flow));
  float folds = turbulence(vec2(p.x * 32.0 + flow * 4.1, p.y * 8.0 - uTime * 2.7));
  fuel += (grain - 0.5) * 0.72;
  float flame = smoothstep(-0.12, 0.21, fuel);
  float heat = clamp(fuel * 0.91 + (flow - 0.37) * 0.48 + (folds - 0.5) * 0.80, 0.0, 1.0);
  vec3 fire = mix(vec3(0.96, 0.36, 0.09), vec3(1.0, 0.76, 0.32), smoothstep(0.0, 0.49, heat));
  fire = mix(fire, vec3(1.0, 0.97, 0.74), smoothstep(0.41, 0.86, heat));

  // Sample the painting only to keep the tripod and crossed logs in front of the fire.
  float poleX = 0.56 + (0.76 - uv.y) * 0.35;
  float pole = (1.0 - smoothstep(0.010, 0.029, abs(uv.x - poleX)))
    * (1.0 - smoothstep(0.34, 0.63, paint.r));
  float logs = smoothstep(0.73, 0.85, uv.y) * (1.0 - smoothstep(0.10, 0.29, paint.r));
  float occlusion = max(pole, logs);
  float bed = -0.035 + 0.55 * p.x * p.x;
  flame *= (1.0 - occlusion) * smoothstep(bed, bed + 0.065, p.y);

  // Premultiplied source-over layers. Outside their silhouettes the original
  // picture shows through exactly, including where the canvas meets the page.
  float radius = length((p - vec2(0.0, 0.065)) / vec2(0.37, 0.16));
  float glow = (1.0 - smoothstep(0.0, 1.0, radius)) * (0.045 + 0.08 * flow);
  vec4 light = vec4(vec3(1.0, 0.58, 0.22) * glow, glow);
  light = mix(light, vec4(fire, 1.0), flame);
  float ember = min(1.0, sparks(p)) * (1.0 - occlusion);
  gl_FragColor = mix(light, vec4(1.0, 0.78, 0.37, 1.0), ember);
}
