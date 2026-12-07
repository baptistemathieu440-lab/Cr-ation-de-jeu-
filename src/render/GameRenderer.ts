import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import type { QualityPreset } from '../game/settings';
import type { Simulation } from '../sim/Simulation';
import { CameraController } from './CameraController';
import { CharacterRenderer, type CharacterSelection } from './Characters';
import { buildCity, type City } from './CityBuilder';
import { Effects } from './Effects';
import { Environment } from './Environment';
import { VehicleRenderer } from './Vehicles';
import { disposeTextureCache } from './textures';

/**
 * Orchestrateur du rendu : lit l’état de la simulation (lecture seule) et met à jour la scène.
 * Aucune logique de jeu ici : le rendu peut être remplacé sans toucher la simulation.
 */
export class GameRenderer {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly cam: CameraController;
  readonly env: Environment;
  readonly city: City;
  readonly chars: CharacterRenderer;
  readonly vehicles: VehicleRenderer;
  readonly effects: Effects;
  private composer: EffectComposer | null = null;
  private bloom: UnrealBloomPass | null = null;
  private lampLights: THREE.PointLight[] = [];
  private lampTimer = 0;
  private raycaster = new THREE.Raycaster();
  private groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private time = 0;
  frameMs = 0;

  constructor(private canvas: HTMLCanvasElement, preset: QualityPreset, sim: Simulation) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: preset.antialias, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, preset.pixelRatio));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.shadowMap.enabled = preset.shadows;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    const w = canvas.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.cam = new CameraController(w / h);
    this.env = new Environment(this.scene, preset.shadows, preset.shadowMap);
    this.city = buildCity(sim.map, { shadows: preset.shadows, detail: preset.detail, missionId: sim.mission.id, barriers: sim.barriers });
    this.scene.add(this.city.group);
    this.chars = new CharacterRenderer(560, preset.shadows);
    this.scene.add(this.chars.group);
    this.vehicles = new VehicleRenderer(preset.shadows, preset.dynamicLights);
    this.scene.add(this.vehicles.group);
    this.effects = new Effects(preset.rain, preset.dynamicLights);
    this.scene.add(this.effects.group);
    for (let i = 0; i < preset.lampLights; i++) {
      const l = new THREE.PointLight(0xffc98a, 0, 22, 2);
      this.lampLights.push(l);
      this.scene.add(l);
    }
    if (preset.bloom) {
      this.composer = new EffectComposer(this.renderer);
      this.composer.addPass(new RenderPass(this.scene, this.cam.camera));
      this.bloom = new UnrealBloomPass(new THREE.Vector2(w, h), 0.35, 0.5, 0.88);
      this.composer.addPass(this.bloom);
      this.composer.addPass(new OutputPass());
    }
  }

  /** Précompile les shaders (évite les saccades au premier affichage) */
  warmup() {
    this.renderer.compile(this.scene, this.cam.camera);
  }

  resize() {
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.cam.resize(w / h);
    this.composer?.setSize(w, h);
  }

  render(sim: Simulation, dt: number, sel: CharacterSelection, selectedVehicle: number | null) {
    const t0 = performance.now();
    this.time += dt;
    this.cam.update(dt);
    const hour = sim.clockMinutes / 60;
    this.env.update(hour, sim.weather, this.cam.target, dt);
    const night = this.env.night;
    this.city.update(night, this.env.wet, this.time);
    this.chars.update(sim, this.cam.camera, this.city.heightAt, sel, this.time);
    this.vehicles.update(sim, this.time, night, selectedVehicle);
    this.effects.update(sim, dt, this.time, this.cam.target, sim.weather === 'rain');
    this.renderer.toneMappingExposure = 1.0 + night * 0.35;
    // éclairage dynamique des lampadaires proches (qualité élevée)
    this.lampTimer -= dt;
    if (this.lampLights.length && this.lampTimer <= 0) {
      this.lampTimer = 0.5;
      const tgt = this.cam.target;
      const near = [...this.city.lampPositions].sort((a, b) => a.distanceToSquared(tgt) - b.distanceToSquared(tgt));
      this.lampLights.forEach((l, i) => {
        const p = near[i];
        if (p) l.position.copy(p).setY(p.y - 0.4);
        l.intensity = night * 16;
        l.visible = night > 0.05;
      });
    }
    if (this.composer) this.composer.render(dt);
    else this.renderer.render(this.scene, this.cam.camera);
    this.frameMs = performance.now() - t0;
  }

  /** Point du sol sous les coordonnées écran (pixels client) */
  screenToGround(clientX: number, clientY: number): THREE.Vector3 | null {
    const rect = this.canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.cam.camera);
    const out = new THREE.Vector3();
    return this.raycaster.ray.intersectPlane(this.groundPlane, out) ? out : null;
  }

  /** Projection monde → écran (pixels client) ; null si derrière la caméra */
  project(x: number, y: number, z: number): { x: number; y: number } | null {
    const v = new THREE.Vector3(x, y, z).project(this.cam.camera);
    if (v.z > 1) return null;
    const rect = this.canvas.getBoundingClientRect();
    return { x: rect.left + ((v.x + 1) / 2) * rect.width, y: rect.top + ((1 - v.y) / 2) * rect.height };
  }

  dispose() {
    this.city.dispose();
    this.chars.dispose();
    this.vehicles.dispose();
    this.effects.dispose();
    this.env.dispose();
    this.composer?.dispose();
    disposeTextureCache();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }
}
