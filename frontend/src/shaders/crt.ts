// CRT scanline shader for retro pixelated aesthetic.
// Applied as a post-processing filter overlay.

export const crtVertexShader = `
in vec2 aPosition;
out vec2 vTextureCoord;

uniform vec4 uInputSize;
uniform vec4 uOutputFrame;
uniform vec4 uOutputTexture;

vec4 filterVertexPosition(void) {
  vec2 position = aPosition * uOutputFrame.zw + uOutputFrame.xy;
  position.x = position.x * (2.0 / uOutputTexture.x) - 1.0;
  position.y = position.y * (2.0 * uOutputTexture.z / uOutputTexture.y) - uOutputTexture.z;
  return vec4(position, 0.0, 1.0);
}

vec2 filterTextureCoord(void) {
  return aPosition * (uOutputFrame.zw * uInputSize.zw);
}

void main(void) {
  gl_Position = filterVertexPosition();
  vTextureCoord = filterTextureCoord();
}
`;

export const crtFragmentShader = `
precision highp float;
in vec2 vTextureCoord;
out vec4 finalColor;

uniform sampler2D uTexture;
uniform vec4 uInputSize;
uniform float uTime;
uniform float uIntensity;

void main(void) {
  vec2 uv = vTextureCoord;

  // Scanlines
  float scanline = sin(uv.y * uInputSize.y * 1.5) * 0.04 * uIntensity;
  vec3 color = texture(uTexture, uv).rgb;
  color -= scanline;

  // Vignette
  vec2 center = uv - 0.5;
  float vig = 1.0 - dot(center, center) * 0.8 * uIntensity;
  color *= vig;

  // Slight color shift for CRT feel
  color.r *= 1.02;
  color.b *= 0.98;

  finalColor = vec4(color, 1.0);
}
`;