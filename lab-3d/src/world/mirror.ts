import { HalfFloatType, Matrix4, PerspectiveCamera, Plane, Vector3, Vector4, WebGLRenderTarget, type Scene, type WebGLRenderer } from 'three';
import { shared } from './shared';

/** Renders the scene as the still water on the deck sees it. */
export class Mirror {
    readonly target = new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples: 2 });
    private readonly camera = new PerspectiveCamera();
    private readonly flip = new Matrix4().makeScale(1, -1, 1);

    resize(width: number, height: number): void {
        this.target.setSize(Math.max(1, Math.round(width)), Math.max(1, Math.round(height)));
    }

    render(renderer: WebGLRenderer, scene: Scene, eye: PerspectiveCamera): void {
        const { camera } = this;
        eye.updateMatrixWorld();
        // Mirrored at y = 0; flipping the camera's own Y as well keeps the winding of the triangles
        camera.matrixAutoUpdate = false;
        camera.matrix.copy(this.flip).multiply(eye.matrixWorld).multiply(this.flip);
        camera.matrix.decompose(camera.position, camera.quaternion, camera.scale);
        camera.matrixWorld.copy(camera.matrix);
        camera.matrixWorldInverse.copy(camera.matrixWorld).invert();
        camera.projectionMatrix.copy(eye.projectionMatrix);

        // Near plane laid on the water, so nothing below it shows
        const plane = new Plane(new Vector3(0, 1, 0), 0.004).applyMatrix4(camera.matrixWorldInverse);
        const clip = new Vector4(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
        const e = camera.projectionMatrix.elements;
        const corner = new Vector4((Math.sign(clip.x) + e[8]) / e[0], (Math.sign(clip.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]);
        clip.multiplyScalar(2 / clip.dot(corner));
        [e[2], e[6], e[10], e[14]] = [clip.x, clip.y, clip.z + 1, clip.w];
        camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();

        const eyePlace = shared.uEye.value.clone();
        shared.uEye.value.setFromMatrixPosition(camera.matrixWorld);
        const autoUpdate = renderer.shadowMap.autoUpdate;
        renderer.shadowMap.autoUpdate = false;
        renderer.setRenderTarget(this.target);
        renderer.clear();
        renderer.render(scene, camera);
        renderer.setRenderTarget(null);
        renderer.shadowMap.autoUpdate = autoUpdate;
        shared.uEye.value.copy(eyePlace);
    }
}
