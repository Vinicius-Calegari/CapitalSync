import * as THREE from 'three'

/** Piso: a roseta de guilhochê das cédulas, desenhada no shader e revelada do centro para fora. */
export function materialGuilhoche() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { cor: { value: new THREE.Color() }, desenho: { value: 0 }, forca: { value: 0.5 } },
    vertexShader: /* glsl */ `
      varying vec2 vP;
      void main() {
        vec4 mundo = modelMatrix * vec4(position, 1.0);
        vP = mundo.xz;
        gl_Position = projectionMatrix * viewMatrix * mundo;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 cor;
      uniform float desenho;
      uniform float forca;
      varying vec2 vP;

      float linha(float d) {
        float w = fwidth(d);
        return 1.0 - smoothstep(0.4 * w, 1.4 * w, abs(d));
      }

      void main() {
        float r = length(vP);
        float a = atan(vP.y, vP.x);
        float v = 0.0;
        for (int i = 0; i < 8; i++) {
          float f = float(i);
          float raio = 3.0 + f * 1.75;
          float voltas = 14.0 + f * 4.0; // inteiro: a roseta fecha sem emenda
          float onda = 0.42 + 0.05 * f;
          v = max(v, linha(r - raio - onda * sin(a * voltas + f)));
          v = max(v, linha(r - raio - onda * sin(a * voltas + f + 3.14159)));
        }
        float alcance = desenho * 19.0;
        float visivel = (1.0 - smoothstep(alcance - 2.0, alcance, r)) * (1.0 - smoothstep(9.0, 17.0, r));
        gl_FragColor = vec4(cor, v * visivel * forca);
        #include <colorspace_fragment>
      }
    `,
  })
}

/** Blocos com hachura de talho-doce, o traço fino das notas de dinheiro. Usa a cor de cada instância. */
export function materialGravado() {
  return new THREE.ShaderMaterial({
    vertexShader: /* glsl */ `
      varying vec3 vCor;
      varying vec3 vN;
      varying vec3 vP;
      void main() {
        vec4 mundo = modelMatrix * instanceMatrix * vec4(position, 1.0);
        vP = mundo.xyz;
        vN = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal);
        vCor = instanceColor;
        gl_Position = projectionMatrix * viewMatrix * mundo;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vCor;
      varying vec3 vN;
      varying vec3 vP;
      void main() {
        vec3 n = normalize(vN);
        float luz = 0.5 + 0.55 * max(dot(n, normalize(vec3(-0.45, 0.8, 0.5))), 0.0);
        float t = abs(n.y) > 0.5 ? (vP.x + vP.z) * 7.0 : vP.y * 8.0;
        float w = fwidth(t);
        float traco = smoothstep(0.5 - w, 0.5 + w, abs(fract(t) - 0.5) * 2.0);
        // De longe a hachura some, para não virar moiré.
        float forca = 0.24 * (1.0 - smoothstep(0.22, 0.5, w));
        gl_FragColor = vec4(vCor * luz * (1.0 - forca * traco), 1.0);
        #include <colorspace_fragment>
      }
    `,
  })
}

/** Fita de comparação e a "cortina" sob ela; `revela` desenha da esquerda para a direita. */
export function materialFita(cortina: boolean) {
  return new THREE.ShaderMaterial({
    transparent: cortina,
    depthWrite: !cortina,
    side: THREE.DoubleSide,
    uniforms: { cor: { value: new THREE.Color() }, revela: { value: 1 }, cortina: { value: cortina ? 1 : 0 } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 cor;
      uniform float revela;
      uniform float cortina;
      varying vec2 vUv;
      void main() {
        if (vUv.x > revela) discard;
        float alfa = cortina > 0.5 ? mix(0.0, 0.3, vUv.y * vUv.y) : 1.0;
        float brilho = cortina > 0.5 ? 1.0 : 0.82 + 0.18 * vUv.y;
        gl_FragColor = vec4(cor * brilho, alfa);
        #include <colorspace_fragment>
      }
    `,
  })
}
