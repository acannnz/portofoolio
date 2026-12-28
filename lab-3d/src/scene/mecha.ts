import { Group, Material, Mesh } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

/** Material slots defined in tools/build_mecha.py. */
export type MechaSlot = 'armor' | 'frame' | 'visor' | 'socket';

/**
 * Loads the model built by tools/build_mecha.py and gives every slot its material.
 * Nodes: body, head, core_socket, and arm / plate_shoulder / plate_forearm / plate_chest with _L or _R.
 */
export async function loadMecha(materials: Record<MechaSlot, Material>): Promise<Group> {
    const { scene } = await new GLTFLoader().loadAsync(`${import.meta.env.BASE_URL}mecha.glb`);
    scene.traverse((object) => {
        if (!(object instanceof Mesh)) return;
        const slot = (object.material as Material).name as MechaSlot;
        if (!materials[slot]) throw new Error(`Unknown mecha material: ${slot}`);
        object.material = materials[slot];
    });
    return scene;
}
