import * as THREE from 'three';
import type { Weather } from '../sim/types';

/**
 * Ciel dégradé procédural, soleil/lune, étoiles, brouillard et éclairage
 * piloté par l’heure de la journée et la météo.
 */
export class Environment {
  readonly sun: THREE.DirectionalLight;
  readonly hemi: THREE.HemisphereLight;
  readonly ambient: THREE.AmbientLight;
  private sky: THREE.Mesh;
  private skyMat: THREE.ShaderMaterial;
  private stars: THREE.Points;
  private fog: THREE.FogExp2;
  night = 0;
  wet = 0;
  private wetTarget = 0;

  constructor(scene: THREE.Scene, shadows: boolean, shadowMap: number) {
    this.sun = new THREE.DirectionalLight(0xfff1dc, 2.6);
    this.sun.castShadow = shadows;
    if (shadows) {
      this.sun.shadow.mapSize.set(shadowMap, shadowMap);
      const c = this.sun.shadow.camera;
      c.left = -70;
      c.right = 70;
      c.top = 70;
      c.bottom = -70;
      c.near = 1;
      c.far = 300;
      this.sun.shadow.bias = -0.0004;
      this.sun.shadow.normalBias = 0.04;
    }
    scene.add(this.sun, this.sun.target);
    this.hemi = new THREE.HemisphereLight(0xbfd8ff, 0x4a4036, 0.9);
    this.ambient = new THREE.AmbientLight(0x404a5a, 0.25);
    scene.add(this.hemi, this.ambient);

    this.skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        top: { value: new THREE.Color(0x3d6fb6) },
        horizon: { value: new THREE.Color(0xcfe0f2) },
        sunDir: { value: new THREE.Vector3(0, 1, 0) },
        sunColor: { value: new THREE.Color(0xfff0c8) },
        sunSize: { value: 0.9995 },
      },
      vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: `uniform vec3 top; uniform vec3 horizon; uniform vec3 sunDir; uniform vec3 sunColor; uniform float sunSize; varying vec3 vDir;
        void main(){ float h = clamp(vDir.y, -0.1, 1.0); vec3 col = mix(horizon, top, pow(max(h,0.0), 0.55));
        float d = dot(normalize(vDir), normalize(sunDir)); col += sunColor * smoothstep(sunSize, 1.0, d) * 2.0; col += sunColor * pow(max(d,0.0), 64.0) * 0.25;
        gl_FragColor = vec4(col, 1.0); }`,
    });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(900, 32, 16), this.skyMat);
    this.sky.renderOrder = -10;
    scene.add(this.sky);

    const n = 1200;
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const u = Math.random() * Math.PI * 2;
      const v = Math.acos(Math.random() * 0.9 + 0.1);
      pos[i * 3] = Math.sin(v) * Math.cos(u) * 850;
      pos[i * 3 + 1] = Math.cos(v) * 850;
      pos[i * 3 + 2] = Math.sin(v) * Math.sin(u) * 850;
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.stars = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xffffff, size: 1.6, sizeAttenuation: false, transparent: true, opacity: 0, fog: false }));
    scene.add(this.stars);

    this.fog = new THREE.FogExp2(0xcfe0f2, 0.0025);
    scene.fog = this.fog;
  }

  /** heure en heures décimales, focus = point regardé (suivi de l’ombre) */
  update(hour: number, weather: Weather, focus: THREE.Vector3, dt: number) {
    const h = ((hour % 24) + 24) % 24;
    // élévation solaire approximative (lever 6h, coucher 20h30)
    const dayT = (h - 6) / 14.5;
    const elev = Math.sin(Math.PI * dayT);
    const sunUp = Math.max(0, elev);
    const night = h >= 7.5 && h <= 18.5 ? 0 : h > 18.5 && h < 21 ? (h - 18.5) / 2.5 : h >= 21 || h < 5.5 ? 1 : 1 - (h - 5.5) / 2;
    this.night = THREE.MathUtils.clamp(night, 0, 1);
    const az = Math.PI * (dayT - 0.5) * 1.1;
    const sunDir = new THREE.Vector3(Math.sin(az) * 0.8, Math.max(0.12, elev), -Math.cos(az) * 0.5 - 0.3).normalize();
    const cloudy = weather === 'cloudy' ? 0.5 : weather === 'rain' ? 0.85 : weather === 'fog' ? 0.7 : 0;
    this.wetTarget = weather === 'rain' ? 1 : weather === 'fog' ? 0.3 : 0;
    this.wet += (this.wetTarget - this.wet) * Math.min(1, dt * 0.15);

    // couleurs du ciel
    const dayTop = new THREE.Color(0x3d6fb6).lerp(new THREE.Color(0x7d8794), cloudy);
    const dayHor = new THREE.Color(0xcfe0f2).lerp(new THREE.Color(0xa9b0b8), cloudy);
    const duskHor = new THREE.Color(0xf0a060).lerp(new THREE.Color(0x8a8a90), cloudy);
    const nightTop = new THREE.Color(0x05080f);
    const nightHor = new THREE.Color(0x1a2233);
    const dusk = Math.max(0, 1 - Math.abs(elev - 0.08) * 6) * (1 - this.night * 0.6);
    const top = dayTop.clone().lerp(nightTop, this.night);
    const hor = dayHor.clone().lerp(duskHor, dusk * 0.7).lerp(nightHor, this.night);
    this.skyMat.uniforms.top.value.copy(top);
    this.skyMat.uniforms.horizon.value.copy(hor);
    this.skyMat.uniforms.sunDir.value.copy(sunDir);
    this.skyMat.uniforms.sunColor.value.set(this.night > 0.6 ? 0xc8d6ff : 0xfff0c8).multiplyScalar((1 - cloudy * 0.9) * (this.night > 0.6 ? 0.3 : 1));
    this.skyMat.uniforms.sunSize.value = this.night > 0.6 ? 0.9997 : 0.9993;
    (this.stars.material as THREE.PointsMaterial).opacity = this.night * (1 - cloudy);

    // lumières
    const sunCol = new THREE.Color(0xfff1dc).lerp(new THREE.Color(0xffa060), dusk * 0.8);
    const moon = new THREE.Color(0x8ea8d8);
    this.sun.color.copy(this.night > 0.6 ? moon : sunCol);
    this.sun.intensity = this.night > 0.6 ? 0.35 : (0.4 + sunUp * 2.4) * (1 - cloudy * 0.6);
    this.sun.position.copy(focus).addScaledVector(sunDir, 120);
    this.sun.target.position.copy(focus);
    this.hemi.intensity = THREE.MathUtils.lerp(0.95, 0.22, this.night) * (1 - cloudy * 0.15);
    this.hemi.color.copy(top).lerp(new THREE.Color(0xffffff), 0.4);
    this.ambient.intensity = THREE.MathUtils.lerp(0.25, 0.32, this.night);
    this.ambient.color.set(this.night > 0.5 ? 0x2a3550 : 0x404a5a);

    // brouillard
    const baseFog = weather === 'fog' ? 0.016 : weather === 'rain' ? 0.008 : 0.0028;
    this.fog.density = baseFog + this.night * 0.002;
    this.fog.color.copy(hor).lerp(new THREE.Color(0x9aa4ad), weather === 'fog' ? 0.5 : 0);
    this.sky.position.copy(focus).setY(0);
    this.stars.position.copy(this.sky.position);
  }

  dispose() {
    this.sky.geometry.dispose();
    this.skyMat.dispose();
    this.stars.geometry.dispose();
    (this.stars.material as THREE.Material).dispose();
  }
}
