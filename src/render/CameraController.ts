import * as THREE from 'three';
import { clamp } from '../core/math';

export type CameraMode = 'tactical' | 'immersive' | 'vehicle';

/**
 * Caméra : vue tactique (orbite RTS, zoom 12→230 m), vue immersive à la 3e personne
 * derrière le commandant, et caméra de poursuite en conduite.
 */
export class CameraController {
  readonly camera: THREE.PerspectiveCamera;
  mode: CameraMode = 'tactical';
  target = new THREE.Vector3(0, 0, 30);
  distance = 85;
  yaw = Math.PI; // regarde vers le nord (-z)
  pitch = 0.92;
  private desiredTarget = new THREE.Vector3(0, 0, 30);
  private desiredDistance = 85;
  /** immersif / véhicule */
  follow = new THREE.Vector3();
  followHeading = 0;
  immersiveYaw = 0;
  immersivePitch = 0.25;
  shake = 0;
  bounds = 140;

  constructor(aspect: number) {
    this.camera = new THREE.PerspectiveCamera(55, aspect, 0.3, 1600);
  }

  setMode(mode: CameraMode) {
    this.mode = mode;
  }

  /** right / forward : déplacement relatif à l’orientation de la caméra */
  pan(right: number, forward: number) {
    const s = this.distance * 0.012;
    const fx = Math.sin(this.yaw);
    const fz = Math.cos(this.yaw);
    this.desiredTarget.x = clamp(this.desiredTarget.x + (-fz * right + fx * forward) * s, -this.bounds, this.bounds);
    this.desiredTarget.z = clamp(this.desiredTarget.z + (fx * right + fz * forward) * s, -this.bounds, this.bounds);
  }

  /** Déplace le point visé en unités monde (pas de mise à l’échelle) */
  panWorld(dx: number, dz: number) {
    this.desiredTarget.x = clamp(this.desiredTarget.x + dx, -this.bounds, this.bounds);
    this.desiredTarget.z = clamp(this.desiredTarget.z + dz, -this.bounds, this.bounds);
  }

  focus(x: number, z: number, distance?: number) {
    this.desiredTarget.set(x, 0, z);
    if (distance) this.desiredDistance = distance;
  }

  zoom(delta: number) {
    if (this.mode === 'tactical') {
      this.desiredDistance = clamp(this.desiredDistance * (1 + delta), 12, 230);
    } else {
      this.immersiveDist = clamp(this.immersiveDist * (1 + delta), 2.5, 14);
    }
  }
  immersiveDist = 5;

  rotate(dYaw: number, dPitch: number) {
    if (this.mode === 'tactical') {
      this.yaw += dYaw;
      this.pitch = clamp(this.pitch + dPitch, 0.35, 1.45);
    } else {
      this.immersiveYaw += dYaw;
      this.immersivePitch = clamp(this.immersivePitch + dPitch, -0.15, 1.1);
    }
  }

  update(dt: number) {
    const k = 1 - Math.exp(-dt * 8);
    if (this.mode === 'tactical') {
      this.target.lerp(this.desiredTarget, k);
      this.distance += (this.desiredDistance - this.distance) * k;
      const cp = Math.cos(this.pitch);
      const sp = Math.sin(this.pitch);
      this.camera.position.set(
        this.target.x - Math.sin(this.yaw) * cp * this.distance,
        this.target.y + sp * this.distance,
        this.target.z - Math.cos(this.yaw) * cp * this.distance,
      );
      this.camera.lookAt(this.target);
    } else {
      const yaw = this.mode === 'vehicle' ? this.followHeading + this.immersiveYaw : this.immersiveYaw;
      const d = this.mode === 'vehicle' ? this.immersiveDist * 2.2 : this.immersiveDist;
      const h = this.mode === 'vehicle' ? 1.2 : 1.7;
      const look = new THREE.Vector3(this.follow.x, this.follow.y + h, this.follow.z);
      const cp = Math.cos(this.immersivePitch);
      const sp = Math.sin(this.immersivePitch);
      const want = new THREE.Vector3(look.x - Math.sin(yaw) * cp * d, look.y + sp * d + 0.4, look.z - Math.cos(yaw) * cp * d);
      this.camera.position.lerp(want, 1 - Math.exp(-dt * 10));
      this.camera.lookAt(look.x + Math.sin(yaw) * 2, look.y, look.z + Math.cos(yaw) * 2);
      this.target.copy(this.follow);
      this.desiredTarget.copy(this.follow);
    }
    if (this.shake > 0) {
      this.camera.position.x += (Math.random() - 0.5) * this.shake;
      this.camera.position.y += (Math.random() - 0.5) * this.shake;
      this.shake = Math.max(0, this.shake - dt * 2);
    }
  }

  resize(aspect: number) {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }
}
